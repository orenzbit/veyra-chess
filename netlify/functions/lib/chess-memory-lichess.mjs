import crypto from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { canonicalizeGame, matchVerifiedProviderGame, saveVerifiedProviderAlias } from './chess-memory-import.mjs';
import { continuedCursor, providerCursor, refreshFields } from './chess-memory-refresh.mjs';
import { cleanUsername, parseHeaders } from './puzzle-sources.mjs';
import { sameRecordedGame } from './chess-memory-pgn.mjs';
import { projectImportedPlies } from './chess-memory-plies.mjs';

const enc = encodeURIComponent;
const MAX_PAGE = 100;
const PROVIDER_MAX = 1000;
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_LINE_BYTES = 2 * 1024 * 1024;
const sha = value => crypto.createHash('sha256').update(String(value)).digest('hex');

function providerError(code, status = 503) {
  const error = new Error(code);
  error.code = code;
  error.statusCode = status;
  return error;
}

async function boundedText(response, maxBytes) {
  if (!response.ok) throw providerError(response.status === 429 ? 'provider_rate_limited' : 'provider_unavailable', response.status === 429 ? 429 : 503);
  // 204/206 are "ok" to fetch, but neither is proof of a complete page.
  if (response.status !== 200 || response.headers?.has?.('content-range')) {
    await response.body?.cancel?.();
    throw providerError('provider_invalid_ndjson');
  }
  if (Number(response.headers?.get?.('content-length')) > maxBytes) {
    await response.body?.cancel?.();
    throw providerError('provider_response_too_large');
  }
  if (!response.body?.getReader) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) throw providerError('provider_response_too_large');
    return text;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw providerError('provider_response_too_large');
      }
      chunks.push(Buffer.from(value));
    }
  } finally { reader.releaseLock?.(); }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size)); }
  catch { throw providerError('provider_invalid_ndjson'); }
}

function parseNdjson(text) {
  if (!text.trim()) return [];
  if (!text.endsWith('\n')) throw providerError('provider_invalid_ndjson');
  const lines = text.split(/\r?\n/);
  if (!lines.at(-1)?.trim()) lines.pop();
  const games = [];
  for (const line of lines) {
    if (!line.trim()) continue;
    if (Buffer.byteLength(line, 'utf8') > MAX_LINE_BYTES) throw providerError('provider_line_too_large');
    try {
      const row = JSON.parse(line);
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('not object');
      games.push(row);
    } catch { throw providerError('provider_invalid_ndjson'); }
  }
  return games;
}

function validProviderRow(row) {
  return typeof row?.id === 'string' && /^[A-Za-z0-9]{8}$/.test(row.id) &&
    Number.isSafeInteger(row.createdAt) && row.createdAt > 0 && row.createdAt <= 8640000000000000 &&
    typeof row.pgn === 'string' && row.pgn.trim().length > 10 && !row.pgn.includes('\0');
}
function sameProviderRecord(a, b) {
  return a.pgn === b.pgn && a.createdAt === b.createdAt && a.variant === b.variant && a.speed === b.speed &&
    isDeepStrictEqual(a.clocks, b.clocks) && ['white', 'black'].every(side =>
      a.players?.[side]?.user?.id === b.players?.[side]?.user?.id &&
      a.players?.[side]?.rating === b.players?.[side]?.rating);
}
function olderThanCursor(row, cursor) {
  if (!cursor || !Number.isSafeInteger(cursor.createdAt) || typeof cursor.id !== 'string') return true;
  return row.createdAt < cursor.createdAt || (row.createdAt === cursor.createdAt && row.id < cursor.id);
}

export async function fetchLichessMemoryPage({ username, cursor = {}, limit = MAX_PAGE, fetchImpl = fetch, maxBytes = MAX_BYTES, timeoutMs = 12000 } = {}) {
  const clean = cleanUsername(username);
  if (!clean) throw providerError('bad_username', 400);
  const pageLimit = Math.max(1, Math.min(MAX_PAGE, Number.isFinite(Number(limit)) ? Math.floor(Number(limit)) : MAX_PAGE));
  const url = new URL(`https://lichess.org/api/games/user/${encodeURIComponent(clean)}`);
  url.searchParams.set('pgnInJson', 'true');
  url.searchParams.set('clocks', 'true');
  url.searchParams.set('sort', 'dateDesc');
  // Lichess documents createdAt as the by-user time key, but does not promise
  // inclusive/exclusive boundary behavior. Re-fetch one millisecond of overlap.
  if (Number.isSafeInteger(cursor?.createdAt) && cursor.createdAt > 0) url.searchParams.set('until', String(cursor.createdAt + 1));
  const deadline = Date.now() + Math.max(1, Math.min(12000, Number(timeoutMs) || 12000));
  let requestMax = Math.min(PROVIDER_MAX, pageLimit + 1);
  let rows;
  let remainingBytes = Math.max(1, Math.min(MAX_BYTES, Number(maxBytes) || MAX_BYTES));
  const byId = new Map();
  while (true) {
    url.searchParams.set('max', String(requestMax));
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw providerError('provider_timeout');
    const signal = AbortSignal.timeout(Math.ceil(remaining));
    try {
      const response = await fetchImpl(url, { headers: { accept: 'application/x-ndjson' }, signal, redirect: 'error' });
      const text = await boundedText(response, remainingBytes);
      remainingBytes -= Buffer.byteLength(text, 'utf8');
      rows = parseNdjson(text);
      if (signal.aborted || Date.now() >= deadline) throw providerError('provider_timeout');
    } catch (error) {
      if (signal.aborted || Date.now() >= deadline || error?.name === 'TimeoutError' || error?.name === 'AbortError') throw providerError('provider_timeout');
      throw error;
    }
    for (const row of rows) {
      if (!validProviderRow(row)) throw providerError('provider_invalid_game');
      const prior = byId.get(row.id);
      if (prior && !sameProviderRecord(prior, row)) {
        throw providerError('provider_identity_conflict', 409);
      }
      byId.set(row.id, row);
    }
    const orderedProbe = rows.slice().sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
    const filteredProbe = orderedProbe.filter(row => olderThanCursor(row, cursor));
    const boundary = filteredProbe[pageLimit - 1];
    const lookahead = filteredProbe[pageLimit];
    const tieUnproven = Boolean(boundary && lookahead && boundary.createdAt === lookahead.createdAt);
    const lookaheadNeeded = filteredProbe.length <= pageLimit && rows.length === requestMax;
    if (rows.length < requestMax) break;
    if (!tieUnproven && !lookaheadNeeded) break;
    if (requestMax >= PROVIDER_MAX) throw providerError('timestamp_tie_overflow', 409);
    requestMax = Math.min(PROVIDER_MAX, requestMax * 2);
  }
  // A wider query can reorder tied games. It cannot silently lose a game
  // from an earlier response while advancing the durable cursor.
  if (new Set(rows.map(row => row.id)).size !== byId.size) throw providerError('provider_identity_conflict', 409);
  const ordered = rows.slice().sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  const filtered = ordered.filter(row => olderThanCursor(row, cursor));
  const games = filtered.slice(0, pageLimit);
  if (rows.length === PROVIDER_MAX && games.some(row => row.createdAt === ordered.at(-1)?.createdAt)) {
    throw providerError('timestamp_tie_overflow', 409);
  }
  const hasMore = filtered.length > games.length || rows.length === requestMax;
  // A tie wider than the provider's maximum cannot be paged safely through an
  // until-only API. Fail closed without changing the caller's checkpoint.
  if (!games.length && hasMore) throw providerError('cursor_no_progress', 409);
  const last = games.at(-1);
  return {
    games: games.map(row => ({ ...row, sourceGameId: `https://lichess.org/${row.id}` })),
    cursor: last ? { createdAt: last.createdAt, id: last.id } : (cursor || {}),
    exhausted: !hasMore,
  };
}

const statePath = (userId, provider, username) => `user_chess_memory_provider_imports?select=*&user_id=eq.${enc(userId)}&provider=eq.${provider}&username=eq.${enc(username)}&limit=1`;
async function readState(db, userId, username) {
  const rows = await db(statePath(userId, 'lichess', username));
  return Array.isArray(rows) ? rows[0] || null : null;
}
async function ensureState(db, userId, username) {
  let state = await readState(db, userId, username);
  if (state) return state;
  await db('user_chess_memory_provider_imports?on_conflict=user_id,provider,username', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
    body: JSON.stringify({ user_id: userId, provider: 'lichess', username, cursor: {}, completed: false, revision: 0 }),
  });
  state = await readState(db, userId, username);
  if (!state) throw new Error('provider_import_state_unavailable');
  return state;
}
async function claim(db, userId, username, now) {
  const state = await ensureState(db, userId, username);
  if (state.completed) return { completed: true, state };
  if (Date.parse(state.lease_until || '') > now.getTime()) return { busy: true, state };
  const leaseId = crypto.randomUUID();
  const next = { lease_id: leaseId, lease_until: new Date(now.getTime() + 90000).toISOString(), revision: Number(state.revision || 0) + 1, updated_at: now.toISOString() };
  const base = `user_chess_memory_provider_imports?user_id=eq.${enc(userId)}&provider=eq.lichess&username=eq.${enc(username)}&revision=eq.${enc(state.revision || 0)}`;
  for (const filter of ['lease_until=is.null', `lease_until=lt.${enc(now.toISOString())}`]) {
    const rows = await db(`${base}&${filter}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(next) });
    if (Array.isArray(rows) && rows[0]) return { state: rows[0], leaseId };
  }
  return { busy: true, state: await readState(db, userId, username) };
}
async function release(db, userId, username, leaseId, revision, error, now) {
  if (!leaseId) return;
  try {
    await db(`user_chess_memory_provider_imports?user_id=eq.${enc(userId)}&provider=eq.lichess&username=eq.${enc(username)}&lease_id=eq.${enc(leaseId)}&revision=eq.${enc(revision)}`, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ lease_id: null, lease_until: null, revision: Number(revision) + 1, updated_at: now.toISOString(), last_error: String(error || '').slice(0, 200) || null }),
    });
  } catch {}
}

async function gameByIdentity(db, userId, identityKey) {
  const rows = await db(`user_chess_memory_games?select=identity_key,provider,source_game_id,import_batch_key,game_json&user_id=eq.${enc(userId)}&identity_key=eq.${enc(identityKey)}&limit=1`);
  return Array.isArray(rows) ? rows[0] || null : null;
}
async function aliasesFor(db, userId, sourceId) {
  const gameId = sourceId.split('/').at(-1);
  const rows = await db(`user_chess_memory_aliases?select=identity_key,source_game_id,provider_verified&user_id=eq.${enc(userId)}&source=eq.lichess&source_game_id=like.${enc(`https://lichess.org/${gameId}*`)}&order=provider_verified.desc&limit=20`);
  return Array.isArray(rows) ? rows : [];
}
async function hasBotExclusion(db, userId, identityKey) {
  const rows = await db(`user_chess_memory_aliases?select=training_exclusion_reason&user_id=eq.${enc(userId)}&identity_key=eq.${enc(identityKey)}&training_exclusion_reason=eq.bot_practice&limit=1`);
  return Array.isArray(rows) && rows.length > 0;
}
async function insertMemoryGame(db, userId, item, identityKey, sourceId, batchKey) {
  return db('user_chess_memory_games?on_conflict=user_id,identity_key', {
    method: 'POST', headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
    body: JSON.stringify([{ user_id: userId, identity_key: identityKey, provider: 'lichess', source_game_id: identityKey.startsWith('conflict:') ? null : sourceId, import_batch_key: batchKey, fingerprint: item.fingerprint, game_json: item.gameJson }]),
  });
}
function gameTimeClass(speed) {
  const map = { bullet: 'bullet', ultrabullet: 'bullet', blitz: 'blitz', rapid: 'rapid', classical: 'classical', correspondence: 'daily' };
  const key = typeof speed === 'string' ? speed.toLowerCase() : '';
  return Object.hasOwn(map, key) ? map[key] : null;
}
function playerColor(row, username) {
  const wanted = username.toLowerCase();
  const whiteId = row.players?.white?.user?.id;
  const blackId = row.players?.black?.user?.id;
  // Never assign an opponent's decisions to the owner on contradictory proof.
  const headers = parseHeaders(row.pgn);
  for (const [name, id] of [[headers.White, whiteId], [headers.Black, blackId]]) {
    if (name && typeof id === 'string' && name.trim().toLowerCase() !== id.toLowerCase()) return null;
  }
  const white = typeof whiteId === 'string' && whiteId.toLowerCase() === wanted;
  const black = typeof blackId === 'string' && blackId.toLowerCase() === wanted;
  if ((!white && headers.White?.trim().toLowerCase() === wanted) ||
      (!black && headers.Black?.trim().toLowerCase() === wanted)) return null;
  return white === black ? null : white ? 'w' : 'b';
}
function itemUnverified(item, canonicalGame = item.gameJson) {
  return !item.gameJson.trainingEligible || !item.plyFacts || canonicalGame?.provenanceWarning === 'provider_source_content_mismatch';
}
async function persistLichessGame(db, userId, username, row, batchKey) {
  const sourceId = row.sourceGameId;
  const color = playerColor(row, username);
  const variant = String(row.variant || 'unknown');
  const excluded = variant.toLowerCase() !== 'standard';
  const item = canonicalizeGame({ provider: 'lichess', sourceGameId: sourceId, url: sourceId, pgn: row.pgn,
    userColor: color, createdAt: row.createdAt, providerTimeClass: gameTimeClass(row.speed), sourceSpeed: row.speed,
    clocks: row.clocks, whiteRating: row.players?.white?.rating, blackRating: row.players?.black?.rating,
    variant, trainingExcluded: excluded });
  async function confirm(stored) {
    const key = stored.identity_key;
    await projectImportedPlies(db, userId, key, item, stored.game_json);
    const quarantined = stored.game_json.provenanceWarning === 'provider_source_content_mismatch';
    const practice = await hasBotExclusion(db, userId, key);
    await saveVerifiedProviderAlias(db, userId, key, item, stored.game_json, { practice, quarantined });
    const added = stored.import_batch_key === batchKey;
    return { added, duplicate: !added, unverified: itemUnverified(item, stored.game_json) };
  }
  let identityKey = item.identityKey;
  const aliases = await aliasesFor(db, userId, sourceId);
  const verified = await matchVerifiedProviderGame(db, userId, item, aliases);
  if (verified) return confirm(verified);
  for (const alias of aliases) {
    const existing = await gameByIdentity(db, userId, alias.identity_key);
    if (existing?.game_json?.pgn && sameRecordedGame(row.pgn, existing.game_json.pgn)) {
      return confirm(existing);
    }
  }
  const existing = await gameByIdentity(db, userId, identityKey);
  if (existing) {
    if (sameRecordedGame(row.pgn, existing.game_json?.pgn)) {
      return confirm(existing);
    }
    identityKey = `conflict:${sha(`lichess\n${sourceId}\n${sha(row.pgn)}`)}`;
    item.gameJson.trainingEligible = false;
    item.gameJson.provenanceWarning = 'provider_source_content_mismatch';
  }
  let rows = await insertMemoryGame(db, userId, item, identityKey, sourceId, batchKey);
  let stored = Array.isArray(rows) && rows[0] || await gameByIdentity(db, userId, identityKey);
  if (!sameRecordedGame(row.pgn, stored?.game_json?.pgn)) {
    identityKey = `conflict:${sha(`lichess\n${sourceId}\n${sha(row.pgn)}`)}`;
    item.gameJson.trainingEligible = false;
    item.gameJson.provenanceWarning = 'provider_source_content_mismatch';
    rows = await insertMemoryGame(db, userId, item, identityKey, sourceId, batchKey);
    stored = Array.isArray(rows) && rows[0] || await gameByIdentity(db, userId, identityKey);
    if (!sameRecordedGame(row.pgn, stored?.game_json?.pgn)) throw new Error('provider_content_not_confirmed');
  }
  return confirm(stored);
}

export async function getLichessImportState(db, userId, username) {
  const clean = cleanUsername(username);
  if (!clean) return null;
  return readState(db, userId, clean.toLowerCase());
}
export function lichessStatusDto(state, now = Date.now()) {
  if (!state) return null;
  return { provider: 'lichess', username: state.username, cursor: providerCursor(state.cursor), completed: Boolean(state.completed),
    ...refreshFields(state, 'lichess'),
    gamesSeen: Number(state.games_seen || 0), gamesAdded: Number(state.games_added || 0), gamesDuplicate: Number(state.games_duplicate || 0),
    gamesUnverified: Number(state.games_unverified || 0), updatedAt: state.updated_at || null,
    busy: Boolean(state.lease_until && Date.parse(state.lease_until) > now) };
}
export async function getLichessMemoryStatus(db, userId, username) {
  return { state: lichessStatusDto(await getLichessImportState(db, userId, username)) };
}

export async function importNextLichessPage({ db, userId, username, fetchImpl = fetch, now = new Date(), pageSize = MAX_PAGE, afterCheckpoint = null } = {}) {
  if (!userId) throw new Error('user_required');
  const clean = cleanUsername(username);
  if (!clean) throw providerError('bad_username', 400);
  const normalized = clean.toLowerCase();
  const claimResult = await claim(db, userId, normalized, now);
  if (claimResult.completed) return { status: 'complete', state: claimResult.state, added: 0, duplicates: 0, unverified: 0 };
  if (claimResult.busy) return { status: 'busy', state: claimResult.state, added: 0, duplicates: 0, unverified: 0 };
  const claimed = claimResult.state;
  let added = 0, duplicates = 0, unverified = 0;
  try {
    const page = await fetchLichessMemoryPage({ username: clean, cursor: providerCursor(claimed.cursor), limit: pageSize, fetchImpl });
    const batchKey = sha(`veyra-chess-memory-lichess-v1\n${normalized}\n${JSON.stringify(claimed.cursor || {})}`);
    const seen = new Set();
    for (const game of page.games) {
      if (seen.has(game.id)) { duplicates++; continue; }
      seen.add(game.id);
      const result = await persistLichessGame(db, userId, normalized, game, batchKey);
      if (result.added) added++;
      if (result.duplicate) duplicates++;
      if (result.unverified) unverified++;
    }
    if (afterCheckpoint) await afterCheckpoint({ phase: 'before-checkpoint', state: claimed, page });
    const updated = { cursor: continuedCursor(claimed.cursor, page.cursor), completed: Boolean(page.exhausted), games_seen: Number(claimed.games_seen || 0) + page.games.length,
      games_added: Number(claimed.games_added || 0) + added, games_duplicate: Number(claimed.games_duplicate || 0) + duplicates,
      games_unverified: Number(claimed.games_unverified || 0) + unverified, lease_id: null, lease_until: null,
      revision: Number(claimed.revision) + 1, updated_at: now.toISOString(), last_error: null };
    const saved = await db(`user_chess_memory_provider_imports?user_id=eq.${enc(userId)}&provider=eq.lichess&username=eq.${enc(normalized)}&lease_id=eq.${enc(claimResult.leaseId)}&revision=eq.${enc(claimed.revision)}`, {
      method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(updated),
    });
    if (!Array.isArray(saved) || !saved[0]) throw new Error('checkpoint_not_confirmed');
    if (afterCheckpoint) await afterCheckpoint({ phase: 'after-checkpoint', state: saved[0], page });
    return { status: page.exhausted ? 'complete' : 'more', state: saved[0], added, duplicates, unverified, pageGames: page.games.length };
  } catch (error) {
    const reason = /^(?:provider_[a-z_]+|timestamp_tie_overflow|cursor_no_progress)$/.test(error?.code) ? error.code : 'import_failed';
    await release(db, userId, normalized, claimResult.leaseId, Number(claimed.revision), reason, now);
    throw error;
  }
}
