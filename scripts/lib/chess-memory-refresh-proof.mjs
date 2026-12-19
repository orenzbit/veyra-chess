import assert from 'node:assert/strict';
import { startMemoryRefresh } from '../../netlify/functions/lib/chess-memory-refresh.mjs';
import { getChessMemoryStatus, importNextChessComPage } from '../../netlify/functions/lib/chess-memory-import.mjs';
import { getLichessMemoryStatus, importNextLichessPage } from '../../netlify/functions/lib/chess-memory-lichess.mjs';
import { getMemoryHistoryPage, getTrainingMemoryPage } from '../../netlify/functions/lib/chess-memory-plies.mjs';

// Same assertions run against an empty test double and a fresh PostgREST
// fixture. No network calls to either chess provider.
export async function checkMemoryRefresh(db, userId) {
  const username = 'refreshfixture';
  let requests = 0;
  const table = 'user_chess_memory_games?select=identity_key,game_json&user_id=eq.' + encodeURIComponent(userId);
  const rows = provider => db(table + '&provider=eq.' + provider + '&order=identity_key.asc');
  for (const provider of ['chesscom', 'lichess']) {
    const chess = provider === 'chesscom';
    const source = { userId, username, provider, db };
    const load = chess ? importNextChessComPage : importNextLichessPage;
    const status = async () => (await (chess ? getChessMemoryStatus : getLichessMemoryStatus)(db, userId, username)).state;
    const restart = (refreshKey, extra) => startMemoryRefresh({ ...source, refreshKey, ...extra });
    let size = 0, divergent = false;
    const fetchImpl = async (url) => {
      requests++;
      const month = 'https://api.chess.com/pub/player/' + username + '/games/2026/01';
      if (chess && url.endsWith('/archives')) return Response.json({ archives: size ? [month] : [] });
      const games = Array.from({ length: size }, (_, i) => {
        const id = 'XX00000' + (size - i);
        const pgn = '[White "refreshfixture"]\n[Black "Rival"]\n[Result "*"]\n\n' +
          (divergent && i === 0 ? '1. c4 c5 *' : '1. d4 d5 *');
        if (chess) return { pgn, url: 'https://www.chess.com/game/live/' + (5000 + size - i), end_time: 100 + size - i, time_class: 'rapid' };
        return { pgn, id, createdAt: 100000 + size - i, variant: 'standard', speed: 'rapid',
          players: { white: { user: { id: username } }, black: { user: { id: 'rival' } } } };
      });
      if (chess) { assert.equal(url, month); return Response.json({ games }); }
      const until = Number(url.searchParams.get('until')) || Infinity;
      const max = Number(url.searchParams.get('max'));
      return new Response(games.filter(row => row.createdAt <= until).slice(0, max).map(row => JSON.stringify(row) + '\n').join(''));
    };
    const page = opts => load({ db, userId, username, pageSize: 1, fetchImpl, ...opts });
    assert.equal(await status(), null);
    await assert.rejects(restart('0'.repeat(64)), /refresh_conflict/);
    assert.equal(await status(), null, 'no checkpoint synthesized on a stale refresh');
    assert.equal((await page()).status, 'complete');
    const initial = await status();
    assert.equal(initial.gamesSeen, 0);
    assert.match(initial.refreshKey, /^[0-9a-f]{64}$/);
    size = 2;
    const before = requests;
    assert.equal((await page()).status, 'complete', 'a lost success response does not trigger a refresh');
    assert.equal(requests, before);
    await assert.rejects(restart(initial.refreshKey, { username: 'another' }), /refresh_conflict/);
    await assert.rejects(restart(initial.refreshKey, { provider: chess ? 'lichess' : 'chesscom' }), /refresh_conflict/);
    const opened = await Promise.all([restart(initial.refreshKey), restart(initial.refreshKey)]);
    assert.equal(opened[0].revision, opened[1].revision, 'one transition for two clients');
    assert.equal(requests, before);
    const pending = await status();
    assert.deepEqual(pending.cursor, {});
    assert.deepEqual(pending.scan, { seen: 0, added: 0, duplicates: 0, unverified: 0 });
    assert.equal(pending.refreshKey, undefined);
    await assert.rejects(page({ afterCheckpoint: async ({ phase }) => {
      if (phase !== 'before-checkpoint') return;
      assert.equal((await restart(initial.refreshKey)).lease_id != null, true);
      await assert.rejects(restart('f'.repeat(64)), /refresh_conflict/);
      throw Error('retry_fixture');
    } }), /retry_fixture/);
    assert.equal((await rows(provider)).length, 1);
    assert.deepEqual((await status()).scan, pending.scan);
    assert.equal((await page()).status, 'more');
    const halfway = await status();
    assert.equal(halfway.scan.added, 1);
    assert.equal('_scan' in halfway.cursor, false);
    await restart(initial.refreshKey);
    assert.deepEqual(await status(), halfway, 'redelivery cannot rewind partial progress');
    assert.equal((await page()).status, 'complete');
    const first = await status();
    assert.notEqual(first.refreshKey, initial.refreshKey);
    assert.deepEqual(first.scan, { seen: 2, added: 2, duplicates: 0, unverified: 0 });
    const original = await rows(provider);
    assert.equal(original.length, 2);
    assert.equal((await restart(initial.refreshKey)).completed, true);
    // Simulate a lost acknowledgement on the CAS itself.
    const disconnected = async (path, options) => {
      const result = await db(path, options);
      if (options?.method === 'PATCH') throw Error('ack_lost');
      return result;
    };
    await assert.rejects(restart(first.refreshKey, { db: disconnected }), /ack_lost/);
    const resumed = await restart(first.refreshKey);
    assert.equal(resumed.completed, false);
    await assert.rejects(restart(initial.refreshKey), /refresh_conflict/);
    size = 3;
    for (const expected of ['more', 'more', 'complete']) assert.equal((await page()).status, expected);
    const final = await status();
    assert.deepEqual(final.scan, { seen: 3, added: 1, duplicates: 2, unverified: 0 });
    assert.equal(final.gamesAdded, 3);
    assert.equal(final.gamesSeen, 5);
    assert.equal(final.gamesDuplicate, 2);
    assert.notEqual(first.refreshKey, final.refreshKey);
    const all = await rows(provider);
    assert.equal(all.length, 3);
    assert.deepEqual(all.filter(row => original.some(old => old.identity_key === row.identity_key)), original);
    await restart(final.refreshKey);
    for (const expected of ['more', 'more', 'complete']) assert.equal((await page()).status, expected);
    assert.deepEqual((await status()).scan, { seen: 3, added: 0, duplicates: 3, unverified: 0 });
    assert.deepEqual(await rows(provider), all, 'same history must not change archived games');
    await restart((await status()).refreshKey);
    divergent = true;
    await assert.rejects(page(), { code: 'provider_identity_conflict' });
    const conflict = await status();
    assert.equal(conflict.completed, false);
    assert.equal(conflict.busy, false);
    assert.deepEqual(conflict.cursor, {});
    assert.equal(conflict.scan.seen, 0);
    assert.deepEqual(await rows(provider), all, 'one stable provider ID cannot create another game');
    const eligible = async () => db('user_chess_memory_aliases?select=identity_key&user_id=eq.' +
      encodeURIComponent(userId) + '&source=eq.' + provider + '&training_eligible=eq.true');
    assert.equal((await eligible()).length, 2, 'conflicting source proof is suspended');
    const remaining = new Set((await eligible()).map(row => row.identity_key));
    const identityKey = all.find(row => !remaining.has(row.identity_key)).identity_key;
    assert.equal((await getTrainingMemoryPage(db, userId, { identityKey })).games.length, 0);
    assert.equal((await getMemoryHistoryPage(db, userId, { identityKey })).games.length, 1);
    divergent = false;
    for (const expected of ['more', 'more', 'complete']) assert.equal((await page()).status, expected);
    assert.equal((await eligible()).length, 3, 'an exact replay restores only the matching grant');
    assert.equal((await getTrainingMemoryPage(db, userId, { identityKey })).games.length, 1);
    assert.deepEqual(await rows(provider), all);
  }
  assert.equal((await db(table)).length, 6);
}
