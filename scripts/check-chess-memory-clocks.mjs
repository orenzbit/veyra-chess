import assert from 'node:assert/strict';
import { createFakeSupabase } from './lib/fake-supabase.mjs';
import { canonicalizeGame } from '../netlify/functions/lib/chess-memory-import.mjs';
import { validateMemoryPgn } from '../netlify/functions/lib/chess-memory-pgn.mjs';
import { getMemoryHistoryPage, getTrainingMemoryPage, projectImportedPlies } from '../netlify/functions/lib/chess-memory-plies.mjs';

const pgn = '[UTCDate "2026.12.01"]\n[Event "Clock alignment"]\n[Result "*"]\n\n' +
  '{[%clk 1:00:00]} 1.e4!{[%clk 0:04:59.75]} (1. d4 {[%clk 0:00:01]} (1. c4)) ' +
  '1...e5 2.Nf3 $1 {[%emt 0:00:02] [%clk 0:04:58.5]} Nc6 ; [%clk 0:00:00]\n' +
  '3. Bb5 {[%clk 0:61:00]} a6 {[%clk 0:03:40]} {[%clk 0:03:39]} *';
const clocks = [299.75, null, 298.5, 0, null, null];
const standard = pgn.replace('1.e4!', '1.e4');
assert.deepEqual(validateMemoryPgn(standard).clockSecondsAfter, clocks);
assert.deepEqual(validateMemoryPgn(standard, { replay: false }).clockSecondsAfter, clocks);
assert.deepEqual(validateMemoryPgn('1.e4 1... {[%clk 0:00:01]} e5 *').clockSecondsAfter, [null, null]);
assert.deepEqual(validateMemoryPgn('1.e4 e5 * {[%clk 0:00:01]}').clockSecondsAfter, [null, null]);
const ep = '[SetUp "1"]\n[FEN "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2"]\n\n2. exd6 e.p. {[%clk 0:01:02]} Kf7 *';
assert.deepEqual(validateMemoryPgn(ep).clockSecondsAfter, [62, null], 'e.p. does not consume a ply');
const custom = '[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/8/4K2R b - - 0 2"]\n\n2... Kf7 {[%clk 0:00:30]} 3. Rh2 *';
assert.deepEqual(validateMemoryPgn(custom).clockSecondsAfter, [30, null], 'read the actual side to move');
for (const [providerClocks, expected, sources] of [
  [null, clocks, ['pgn', null, 'pgn', 'pgn', null, null]],
  [[59900, 59800], clocks, ['pgn', null, 'pgn', 'pgn', null, null]],
  [[59834, 59770, 59600, 0, 57032, 53104], [598.34, 597.7, 596, 0, 570.32, 531.04], Array(6).fill('provider')],
]) {
  const db = createFakeSupabase();
  const userId = 'clock-owner';
  const item = canonicalizeGame({ provider: 'lichess', pgn: standard, userColor: 'b', sourceGameId: 'clock-fixture', clocks: providerClocks });
  const key = item.identityKey;
  assert.equal(item.gameJson.date, '2026-12-01');
  delete item.gameJson.date; // A historical document without a projected date.
  db.seed('user_chess_memory_games', [{ user_id: userId, identity_key: key, provider: 'lichess', game_json: item.gameJson }]);
  db.seed('user_chess_memory_aliases', [{ user_id: userId, identity_key: key, source: 'lichess', source_game_id: 'clock-fixture',
    provider_verified: true, training_eligible: true }]);
  await projectImportedPlies(db, userId, key, item, item.gameJson);
  for (const read of [getMemoryHistoryPage, getTrainingMemoryPage]) {
    const plies = [];
    for (const plyAfter of [0, 2, 4]) {
      const page = await read(db, userId, { identityKey: key, plyAfter, plyLimit: 2 });
      assert.equal(page.games[0].plies.length, 2);
      assert.equal(page.games[0].date, '2026-12-01', 'recover the real date from the stored source');
      assert.equal(page.games[0].playedAt, null);
      plies.push(...page.games[0].plies);
    }
    assert.deepEqual(plies.map(ply => ply.clockSecondsAfter), expected);
    assert.deepEqual(plies.map(ply => ply.clockSource), sources);
    assert.ok(plies.every(ply => ply.engineObservations.length === 0), 'clocks never fabricate engine observations');
  }
}
console.log('PASS: post-move clocks, variations, gaps, zero, conflicts, black start, en passant, paged reads and provider centiseconds.');
