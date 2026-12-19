import assert from 'node:assert/strict';
import { importNextLichessPage } from '../../netlify/functions/lib/chess-memory-lichess.mjs';
import { getMemoryHistoryPage, getTrainingMemoryPage } from '../../netlify/functions/lib/chess-memory-plies.mjs';

export async function checkPhaseReads(db, userId) {
  const cases = [
    [null, '1. d4 d5 *', 'opening', 'opening'],
    ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 12', '12... e5 13. e4 *', 'opening', 'middlegame'],
    ['4k3/8/8/8/8/8/q7/Q3K3 w - - 0 18', '18. Qxa2 Kd7 *', 'middlegame', 'endgame'],
    ['4k3/P7/8/8/8/8/8/3QK3 w - - 0 19', '19. a8=Q+ Kf7 *', 'endgame', 'middlegame'],
  ];
  const username = 'phasefixture';
  const rows = cases.map(([fen, moves], i) => ({
    id: 'phas000' + i, createdAt: 10000 - i, variant: 'standard', speed: 'rapid',
    players: { white: { user: { id: username } }, black: { user: { id: 'rival' } } },
    pgn: '[White "PhaseFixture"]\n[Black "Rival"]\n[Result "*"]\n' +
      (fen ? '[SetUp "1"]\n[FEN "' + fen + '"]\n' : '') + '\n' + moves,
  }));
  assert.equal((await getMemoryHistoryPage(db, userId)).games.length, 0);
  const imported = await importNextLichessPage({ db, userId, username,
    fetchImpl: async () => new Response(rows.map(row => JSON.stringify(row) + '\n').join('')) });
  assert.equal(imported.added, rows.length);
  assert.equal(imported.unverified, 0);
  const source = () => db('user_chess_memory_games?select=identity_key,source_game_id,game_json&user_id=eq.' +
    encodeURIComponent(userId) + '&order=identity_key.asc');
  const before = await source();
  assert.equal(before.length, rows.length);
  for (const record of before) {
    const index = rows.findIndex(row => record.source_game_id === 'https://lichess.org/' + row.id);
    assert.ok(index >= 0);
    const [fen, , firstPhase, nextPhase] = cases[index];
    for (const read of [getMemoryHistoryPage, getTrainingMemoryPage]) {
      const fetch = async plyAfter => (await read(db, userId, {
        identityKey: record.identity_key, plyAfter, plyLimit: 1,
      })).games[0];
      const first = await fetch(0);
      assert.equal(first.phaseRule, 'memory-material-v1');
      assert.equal(first.plies[0].phase, firstPhase);
      if (fen) assert.equal(first.plies[0].fenBefore, fen);
      assert.equal(first.nextPlyOffset, 1);
      const next = await fetch(first.nextPlyOffset);
      assert.equal(next.plies[0].phase, nextPhase);
      assert.equal(next.plies[0].clockSecondsAfter, null);
      assert.deepEqual(next.plies[0].engineObservations, []);
      assert.equal(next.pliesComplete, true);
    }
  }
  assert.deepEqual(await source(), before, 'computing the phase did not rewrite history');
}
