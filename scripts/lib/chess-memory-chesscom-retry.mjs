// Run against both the test double and a fresh, owner-seeded, disposable
// PostgREST database. The provider is deterministic, the writes are real
// when a native db is supplied. No credential or account logging.
import assert from 'node:assert/strict';
import { importNextChessComPage, getChessMemoryImportState } from '../../netlify/functions/lib/chess-memory-import.mjs';
import { getTrainingMemoryPage, getMemoryHistoryPage } from '../../netlify/functions/lib/chess-memory-plies.mjs';

export async function checkChessComRetry(db, owner) {
  const username = 'provider_fixture';
  const root = 'https://api.chess.com/pub/player/' + username + '/games/';
  const archive = root + '2026/01';
  const pgn = '[White "provider_fixture"]\n[Black "Opponent"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *';
  const games = Array.from({ length: 5 }, (_, i) => ({
    url: 'https://www.chess.com/game/live/' + (10001 + i), end_time: 1767235000,
    rules: i === 2 ? 'chess960' : 'chess', time_class: 'rapid', time_control: '600',
    pgn: i === 4 ? pgn.replace('e4', 'e9') : pgn,
  }));
  const status = () => getChessMemoryImportState(db, owner, username);
  const rows = table => db('user_chess_memory_' + table + '?select=identity_key&user_id=eq.' + encodeURIComponent(owner));
  const page = (payload = { games }, options = {}) => importNextChessComPage({
    db, userId: owner, username, pageSize: 2,
    fetchImpl: async input => {
      if (input === root + 'archives') return Response.json({ archives: [archive] });
      assert.equal(input, archive);
      return payload instanceof Response ? payload : Response.json(payload);
    }, ...options,
  });
  assert.equal(await status(), null, 'requires a fresh provider checkpoint');
  assert.equal((await rows('games')).length, 0, 'requires an empty test owner');
  const first = await page();
  assert.equal(first.status, 'more');
  const cursor = first.state.cursor;
  assert.equal(cursor.beforeIdentity, games[1].url);
  // Fail after a real saved page. Never report the damaged month as complete.
  for (const [body, code] of [[{}, 'provider_invalid_month'], [{ games: [] }, 'provider_cursor_missing'],
    [{ games: [...games, { uuid: 'no_pgn' }] }, 'provider_invalid_game'],
    [Response.json({ games }, { headers: { 'content-range': 'bytes 0-100/2000' } }), 'provider_invalid_json'],
    [{ games: [{ ...games[2], white: { username: 'not_owner' } }, ...games] }, 'provider_identity_conflict'],
    [{ games: [...games, { ...games[3], time_control: '30' }] }, 'provider_identity_conflict']]) {
    await assert.rejects(page(body), { code });
    const failed = await status();
    assert.deepEqual(failed.cursor, cursor);
    assert.equal(failed.completed, false);
    assert.equal(failed.lease_id, null);
    assert.equal(failed.last_error, code);
    assert.equal(failed.games_seen, 2);
    assert.equal((await rows('games')).length, 2);
  }
  // A second client sees the first lease. Lose the first acknowledgement
  // after committing the source and plies but before moving the checkpoint.
  await assert.rejects(page(undefined, { afterCheckpoint: async ({ phase }) => {
    if (phase === 'before-checkpoint') {
      assert.equal((await page()).status, 'busy');
      throw Error('simulated_interruption');
    }
  } }), /simulated_interruption/);
  assert.equal((await rows('games')).length, 4);
  const failed = await status();
  assert.equal(failed.last_error, 'import_failed');
  assert.deepEqual(failed.cursor, cursor);
  assert.equal(failed.lease_id, null);
  const resumed = await page();
  assert.equal(resumed.status, 'more');
  assert.equal(resumed.state.games_added, 4);
  const finished = await page();
  assert.equal(finished.status, 'complete');
  assert.equal(finished.state.games_seen, 5);
  assert.equal(finished.state.games_added, 5);
  assert.equal(finished.state.games_duplicate, 0);
  assert.equal(finished.state.games_unverified, 2);
  assert.equal(finished.state.last_error, null);
  assert.equal((await rows('games')).length, 5);
  assert.equal((await rows('plies')).length, 12);
  async function collect(read) {
    let after = '';
    const result = [];
    for (let i = 0; i <= games.length; i++) {
      const page = await read(db, owner, { after });
      assert.ok(!page.needsBackfill);
      result.push(...page.games);
      if (!page.nextCursor) {
        assert.equal(new Set(result.map(row => row.identityKey)).size, result.length);
        return result;
      }
      assert.notEqual(page.nextCursor, after);
      after = page.nextCursor;
    }
    assert.fail('cursor did not terminate');
  }
  const history = await collect(getMemoryHistoryPage);
  const training = await collect(getTrainingMemoryPage);
  assert.equal(history.length, 5);
  assert.equal(training.length, 3);
  assert.equal(training.every(game => game.pliesReady && game.timeClass === 'rapid' && game.timeControl === '600'), true);
  const variant = history.find(game => game.sourceGameId === games[2].url);
  assert.equal(variant.variant, 'chess960');
  assert.equal(variant.trainingEligible, false);
  assert.equal(variant.plies.length, 0);
  const replay = await page(undefined, { fetchImpl: () => { throw Error('unexpected_provider_work'); } });
  assert.equal(replay.status, 'complete');
  assert.equal(replay.added, 0);
  assert.equal(replay.state.games_seen, 5);
}
