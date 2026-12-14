// Read-only audit of a freshly imported, isolated Chess.com export cohort.
// This test requires plain mainlines. PGNs with variations must use the
// dedicated synthetic tests so the clock reference stays independent.
import { getMemoryHistoryPage, getTrainingMemoryPage } from '../netlify/functions/lib/chess-memory-plies.mjs';
import { parseHeaders } from '../netlify/functions/lib/puzzle-sources.mjs';
import { auditPartitions } from './lib/chess-memory-partitions.mjs';

function expect(ok, code) { if (!ok) throw new Error(code); }

function sourceStart(pgn) {
  const h = parseHeaders(pgn);
  if (!['UTC', 'GMT'].includes(h.Timezone)) return null;
  const stamp = h.UTCDate?.replaceAll('.', '-') + 'T' + h.UTCTime + 'Z';
  const ms = Date.parse(stamp);
  return Number.isFinite(ms) && new Date(ms).toISOString() === stamp.replace('Z', '.000Z') ? ms : null;
}

// Independent reference using piece counts, not the service classifier.
function expectedPhase(fen) {
  const [board, , , , , number] = fen.split(' ');
  const weight = pattern => (board.match(pattern) || []).length;
  const material = 9 * weight(/q/gi) + 5 * weight(/r/gi) + 3 * weight(/[nb]/gi);
  return material < 17 ? 'endgame' : Number(number) >= 13 ? 'middlegame' : 'opening';
}

function referenceClocks(pgn) {
  const text = pgn.replace(/^\[[^\n]*\]\s*$/gm, '');
  const clocks = [];
  for (const match of text.matchAll(/\{[^{}]*\}|[^\s{}]+/g)) {
    const token = match[0];
    if (!token.startsWith('{')) {
      expect(!/[();]/.test(token), 'unsupported_corpus_notation');
      const move = token.replace(/^\d+\.{1,3}/, '');
      if (move && !/^(?:\*|1-0|0-1|1\/2-1\/2|\$\d+|ep|e\.p\.)$/.test(move)) clocks.push(null);
      continue;
    }
    const reports = [...token.matchAll(/\[%clk (\d+):(\d\d):(\d\d(?:\.\d+)?)\]/g)];
    if (reports.length === 0) continue;
    expect(reports.length === 1 && clocks.length && clocks.at(-1) === null, 'ambiguous_clock_annotation');
    const [, hours, minutes, seconds] = reports[0];
    clocks[clocks.length - 1] = (+hours * 60 + +minutes) * 60 + +seconds;
  }
  return clocks;
}

async function main() {
  const { VALIDATE_POSTGREST_ROOT: root, VALIDATE_OWNER_ID: owner, VALIDATE_SERVICE_JWT: jwt } = process.env;
  expect(/^http:\/\/127\.0\.0\.1:\d{4,5}$/.test(root) && /^[a-f0-9-]{36}$/i.test(owner) && jwt,
    'local_disposable_fixture_required');
  const db = async (path, options = {}) => {
    const read = !options.method || options.method === 'GET';
    expect(read ? /^user_chess_memory_(games|plies|decisions)\?/.test(path) :
      path === 'rpc/get_user_chess_memory_alias_flags' && options.method === 'POST', 'read_only');
    const response = await fetch(root + '/' + path, { ...options, redirect: 'error',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt }, signal: AbortSignal.timeout(15000) });
    expect(response.ok, 'local_database_read_failed');
    return response.json();
  };
  const counts = { games: 0, eligible: 0, unverified: 0, plies: 0, ownerPlies: 0, withClock: 0,
    ownerWithClock: 0, withoutClock: 0, dateKnown: 0, officialClassKnown: 0, sourceClockMismatches: 0,
    phases: { opening: 0, middlegame: 0, endgame: 0 }, ownerPhases: { opening: 0, middlegame: 0, endgame: 0 } };
  const partitionRows = process.env.VALIDATE_MEMORY_PARTITIONS === '1' ? [] : null;
  let cursor = '';
  for (let page = 0; page < 1000; page++) {
    const rows = await db('user_chess_memory_games?select=identity_key,game_json&provider=eq.chesscom&user_id=eq.' +
      encodeURIComponent(owner) + '&order=identity_key.asc&limit=100' + (cursor ? '&identity_key=gt.' + encodeURIComponent(cursor) : ''));
    if (!rows.length) break;
    for (const { identity_key: key, game_json: source } of rows) {
      expect(key > cursor, 'game_cursor_stalled');
      cursor = key;
      counts.games++;
      const allowed = source.legalPgn && source.plyCount > 0;
      const record = partitionRows ? { id: key, verified: false, positions: [] } : null;
      const clocks = allowed ? referenceClocks(source.pgn) : [];
      if (allowed) expect(clocks.length === source.plyCount, 'source_alignment_failed');
      let offset = 0;
      for (let slice = 0; slice < 100; slice++) {
        const options = { identityKey: key, plyAfter: offset, plyLimit: 100 };
        const history = await getMemoryHistoryPage(db, owner, options);
        const training = await getTrainingMemoryPage(db, owner, options);
        const game = history.games[0];
        expect(history.games.length === 1 && game.identityKey === key, 'missing_history_row');
        expect(!training.needsBackfill && training.games.length === Number(allowed), 'eligibility_mismatch');
        if (!allowed) {
          expect(!game.trainingEligible && !game.plies.length, 'unverified_row_exposed');
          counts.unverified++;
          break;
        }
        expect(game.pliesReady && !game.botPractice && game.trainingEligible && game.verifiedProvider === 'chesscom',
          'incomplete_or_wrong_source');
        expect(JSON.stringify(training.games[0]) === JSON.stringify(game), 'history_training_mismatch');
        expect(game.phaseRule === 'memory-material-v1', 'unexpected_phase_rule');
        const side = game.playerColor === 'white' ? 'w' : game.playerColor === 'black' ? 'b' : null;
        expect(side && game.playerColor === source.playerColor, 'owner_color_mismatch');
        if (!offset) {
          if (record) Object.assign(record, { start: sourceStart(source.pgn), end: Date.parse(game.playedAt),
            verified: game.trainingEligible, botPractice: game.botPractice, timeClass: game.timeClass });
          counts.eligible++;
          if (game.date) counts.dateKnown++;
          if (game.timeClass) counts.officialClassKnown++;
        }
        for (const move of game.plies) {
          expect(move.plyIndex === offset, 'ply_gap');
          expect(move.phase === expectedPhase(move.fenBefore), 'phase_mismatch');
          counts.phases[move.phase]++;
          const expected = clocks[offset++];
          if (move.clockSecondsAfter !== expected || move.clockSource !== (expected === null ? null : 'pgn')) {
            counts.sourceClockMismatches++;
          }
          counts.plies++;
          if (expected === null) counts.withoutClock++;
          else counts.withClock++;
          if (move.moverColor === side) {
            if (record) record.positions.push({ fenBefore: move.fenBefore, phase: move.phase });
            counts.ownerPhases[move.phase]++;
            counts.ownerPlies++;
            if (expected !== null) counts.ownerWithClock++;
          }
        }
        if (game.pliesComplete) break;
        expect(game.nextPlyOffset === offset && offset > 0, 'bad_ply_cursor');
      }
      expect(offset === clocks.length, 'truncated_plies');
      if (record) partitionRows.push(record);
    }
    if (rows.length < 100) break;
    expect(page < 999, 'game_page_limit');
  }
  expect(counts.games > 0 && counts.eligible > 0 && counts.games === counts.eligible + counts.unverified,
    'incomplete_corpus');
  expect(!counts.sourceClockMismatches, 'clock_comparison_failed');
  if (partitionRows) counts.partitions = auditPartitions(partitionRows);
  console.log(JSON.stringify(counts));
}

main().catch(error => {
  console.error('Corpus audit stopped', /^[a-z_]+$/.test(error?.message) ? error.message : 'unexpected_error');
  process.exitCode = 1;
});
