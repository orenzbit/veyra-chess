// Disposable loopback fixture only. Replay the local monthly exports through
// the real importer twice. There is no public-provider network fallback.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { parseHeaders } from '../netlify/functions/lib/puzzle-sources.mjs';
import { getChessMemoryStatus, importNextChessComPage } from '../netlify/functions/lib/chess-memory-import.mjs';
import { startMemoryRefresh } from '../netlify/functions/lib/chess-memory-refresh.mjs';

class ProbeError extends Error {}
function check(value, code) { if (!value) throw new ProbeError(code); }
const hash = text => createHash('sha256').update(text).digest('hex');

function exportsFor(name) {
  const prefix = name.toLowerCase() + '-';
  const root = 'https://api.chess.com/pub/player/' + encodeURIComponent(name) + '/games/';
  const months = new Map(), originals = new Map();
  let occurrences = 0;
  for (const file of readdirSync('.', { withFileTypes: true })) {
    if (!file.isFile() || !file.name.toLowerCase().startsWith(prefix)) continue;
    const part = /^(\d{4})-(0[1-9]|1[0-2])(?: \(\d+\))?\.pgn$/i.exec(file.name.slice(prefix.length));
    if (!part) continue;
    const url = root + part[1] + '/' + part[2];
    if (!months.has(url)) months.set(url, []);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file.name));
    for (const pgn of text.split(/(?=^\[Event\s)/m).map(chunk => chunk.trim()).filter(Boolean)) {
      const h = parseHeaders(pgn);
      check(/^https:\/\/www\.chess\.com\//i.test(h.Link) && ['GMT','UTC'].includes(h.Timezone), 'unsupported_export');
      check((h.White?.toLowerCase() === name) !== (h.Black?.toLowerCase() === name), 'unresolved_owner');
      const iso = h.EndDate?.replaceAll('.', '-') + 'T' + h.EndTime + 'Z';
      const end = Date.parse(iso);
      check(Number.isFinite(end) && new Date(end).toISOString() === iso.replace('Z', '.000Z'), 'missing_end');
      const digest = hash(pgn);
      check(!originals.has(h.Link) || originals.get(h.Link) === digest, 'conflicting_pgn');
      originals.set(h.Link, digest);
      months.get(url).push({ pgn, url: h.Link, end_time: end / 1000 });
      occurrences++;
    }
  }
  check(occurrences > 0 && occurrences <= 20000, 'export_count_outside_fixture_limit');
  const fetchImpl = async url => {
    if (url === root + 'archives') return Response.json({ archives: [...months.keys()] });
    check(months.has(url), 'unexpected_provider_request');
    return Response.json({ games: months.get(url) });
  };
  return { fetchImpl, originals, occurrences };
}

function loopbackDb(root, jwt, userId) {
  check(/^http:\/\/127\.0\.0\.1:\d{4,5}$/.test(root) && jwt, 'disposable_postgrest_required');
  return async (path, options = {}) => {
    const method = options.method || 'GET';
    if (method === 'POST' && path === 'rpc/repair_user_chess_memory_validation') {
      check(JSON.parse(options.body).p_user_id === userId, 'unexpected_rpc_owner');
    } else {
      check(/^user_chess_memory_(games|imports|aliases|plies)\?/.test(path) &&
        ['GET','POST','PATCH'].includes(method), 'unexpected_database_operation');
      if (method === 'POST') {
        const rows = [JSON.parse(options.body)].flat();
        check(rows.length && rows.every(row => row.user_id === userId), 'unexpected_insert_owner');
      } else {
        check(new URLSearchParams(path.split('?')[1]).get('user_id') === 'eq.' + userId, 'unexpected_query_owner');
      }
    }
    const response = await fetch(root + '/' + path, { ...options, redirect: 'error',
      headers: { ...options.headers, Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15000) });
    check(response.ok, 'fixture_database_failed');
    const body = await response.text();
    return body ? JSON.parse(body) : null;
  };
}

async function fingerprint(db, userId, originals) {
  const digest = createHash('sha256'), seen = new Set();
  let cursor = '';
  for (let page = 0; page < 1000; page++) {
    const games = await db('user_chess_memory_games?select=identity_key,source_game_id,game_json&user_id=eq.' +
      userId + '&order=identity_key.asc&limit=100' + (cursor ? '&identity_key=gt.' + encodeURIComponent(cursor) : ''));
    if (!games.length) {
      check(seen.size === originals.size, 'missing_games');
      return digest.digest('hex');
    }
    for (const row of games) {
      check(row.identity_key > cursor && !seen.has(row.source_game_id), 'duplicate_game');
      check(originals.get(row.source_game_id) === hash(row.game_json.pgn), 'changed_game');
      seen.add(row.source_game_id);
      cursor = row.identity_key;
      digest.update(JSON.stringify(row)).update('\n');
    }
  }
  throw new ProbeError('read_budget_exhausted');
}

async function main() {
  const { VALIDATE_DISPOSABLE_MEMORY: optIn, VALIDATE_OWNER_ID: userId, VALIDATE_OWNER_NAME: profile,
    VALIDATE_POSTGREST_ROOT: root, VALIDATE_SERVICE_JWT: jwt } = process.env;
  check(optIn === 'empty-local-test-owner' && /^[a-f0-9-]{36}$/i.test(userId) &&
    typeof profile === 'string' && /^[a-z0-9_-]{2,30}$/i.test(profile), 'empty_local_test_owner_required');
  const username = profile.toLowerCase(), db = loopbackDb(root, jwt, userId);
  for (const table of ['games','imports','aliases','plies']) {
    const rows = await db('user_chess_memory_' + table + '?select=user_id&user_id=eq.' + userId + '&limit=1');
    check(Array.isArray(rows) && !rows.length, 'owner_not_empty');
  }
  const { originals, occurrences, fetchImpl } = exportsFor(username);
  const source = { db, userId, username, provider: 'chesscom' };
  async function scan() {
    for (let pages = 1; pages <= 1000; pages++) {
      const result = await importNextChessComPage({ ...source, fetchImpl });
      if (pages % 10 === 0) console.error('Completed pages', pages);
      if (result.status === 'complete') {
        const { state } = await getChessMemoryStatus(db, userId, username);
        check(state?.completed && state.refreshKey, 'checkpoint_missing');
        return { pages, state };
      }
      check(result.status === 'more', 'unexpected_lease');
    }
    throw new ProbeError('import_budget_exhausted');
  }
  const first = await scan();
  check(first.state.gamesSeen === occurrences && first.state.gamesAdded === originals.size &&
    first.state.gamesDuplicate === occurrences - originals.size, 'initial_reconciliation');
  const before = await fingerprint(db, userId, originals);
  await startMemoryRefresh({ ...source, refreshKey: first.state.refreshKey });
  const second = await scan();
  check(second.state.refreshKey !== first.state.refreshKey && second.pages === first.pages &&
    second.state.gamesAdded === originals.size && second.state.gamesSeen === occurrences * 2 &&
    isDeepStrictEqual(second.state.scan, { seen: occurrences, added: 0, duplicates: occurrences,
      unverified: first.state.gamesUnverified }), 'rescan_reconciliation');
  check(before === await fingerprint(db, userId, originals), 'immutable_history_changed');
  console.log(JSON.stringify({ source: 'local_exports', initialPages: first.pages, rescanPages: second.pages,
    occurrences, uniqueGames: originals.size, rescan: second.state.scan, sameArchivedRows: true }));
}

main().catch(error => {
  console.error('Local scan stopped', error instanceof ProbeError ? error.message : 'fixture_failed');
  process.exitCode = 1;
});
