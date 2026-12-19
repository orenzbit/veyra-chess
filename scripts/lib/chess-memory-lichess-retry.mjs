import assert from 'node:assert/strict';
import { getLichessImportState, importNextLichessPage } from '../../netlify/functions/lib/chess-memory-lichess.mjs';
import { getMemoryHistoryPage, getTrainingMemoryPage } from '../../netlify/functions/lib/chess-memory-plies.mjs';

// Exercise the importer unchanged with a test adapter or a fresh loopback owner.
export async function checkLichessRetry(db, userId) {
  const username = 'archivefixture';
  const game = n => ({
    id: 'test000' + n, createdAt: 1000 + n, variant: 'standard', speed: 'blitz',
    players: { white: { user: { id: username } }, black: { user: { id: 'rival' } } },
    pgn: '[White "ArchiveFixture"]\n[Black "Rival"]\n[Result "*"]\n\n1. e4 e5 *',
  });
  const encode = rows => rows.map(row => JSON.stringify(row) + '\n').join('');
  const games = [game(5), game(4), game(3), game(2), game(1)];
  games[0].players = { white: {}, black: { user: { id: username } } };
  games[0].pgn = '[White "Anonymous"]\n[Black "ArchiveFixture"]\n[Result "*"]\n\n1. d4 d5 *';
  games[1].pgn = games[1].pgn.replace('ArchiveFixture', 'SomeoneElse');
  games[2].variant = 'chess960';
  games[3].pgn = games[3].pgn.replace('Rival', 'OtherOpponent');
  games[4].clocks = [1200, 1100];
  const state = () => getLichessImportState(db, userId, username);
  const load = (fetchImpl, pageSize = 10) => importNextLichessPage({ db, userId, username, fetchImpl, pageSize });
  const valid = async url => new Response(encode(games.slice(0, Number(url.searchParams.get('max')))));
  assert.equal(await state(), null);
  assert.equal((await getMemoryHistoryPage(db, userId)).games.length, 0);
  const first = await load(valid, 1);
  assert.equal(first.status, 'more');
  const cursor = first.state.cursor;
  const row = game(1);
  const body = encode([row]);
  const faults = [
    [() => new Response(null, { status: 204 }), 'provider_invalid_ndjson'],
    [() => new Response(body, { status: 206 }), 'provider_invalid_ndjson'],
    [() => new Response(body.slice(0, -1)), 'provider_invalid_ndjson'],
    [() => new Response(Buffer.from(body.replace('e4', 'e4 {\xff}'), 'latin1')), 'provider_invalid_ndjson'],
    [() => new Response(encode([{ ...row, pgn: ' '.repeat(16) }])), 'provider_invalid_game'],
    [() => new Response(encode([{ ...row, pgn: row.pgn + '\0' }])), 'provider_invalid_game'],
    [() => new Response(encode([row, { ...row, speed: 'bullet' }])), 'provider_identity_conflict'],
    [() => new Response(encode([row, { ...row, clocks: [120, 0] }])), 'provider_identity_conflict'],
    [() => new Response(encode([row, { ...row, players: {} }])), 'provider_identity_conflict'],
    [() => new Response(new ReadableStream({ start(c) { c.error(new DOMException('private', 'AbortError')); } })),
      'provider_timeout'],
  ];
  for (const [fault, code] of faults) {
    await assert.rejects(load(fault), { code });
    const saved = await state();
    assert.equal(saved.completed, false);
    assert.equal(saved.lease_id, null);
    assert.equal(saved.lease_until, null);
    assert.equal(saved.last_error, code);
    assert.deepEqual(saved.cursor, cursor);
    assert.equal(saved.games_seen, 1);
    assert.equal((await getMemoryHistoryPage(db, userId)).games.length, 1);
  }
  let sent;
  const last = await load((url, options) => {
    sent = { clocks: url.searchParams.get('clocks'), redirect: options.redirect };
    return valid(url);
  });
  assert.deepEqual(sent, { clocks: 'true', redirect: 'error' });
  assert.equal(last.status, 'complete');
  assert.equal(last.state.games_seen, 5);
  assert.equal(last.state.games_added, 5);
  assert.equal(last.state.games_unverified, 3);
  async function collect(read) {
    let after = '';
    const seen = new Map();
    for (let i = 0; i <= games.length; i++) {
      const page = await read(db, userId, { after });
      for (const game of page.games) {
        assert.equal(seen.has(game.identityKey), false);
        seen.set(game.identityKey, game);
      }
      if (!page.nextCursor) return [...seen.values()];
      assert.notEqual(after, page.nextCursor);
      after = page.nextCursor;
    }
    assert.fail('unbounded history');
  }
  const history = await collect(getMemoryHistoryPage);
  assert.equal(history.length, 5);
  assert.equal(history.filter(x => x.trainingEligible).length, 2);
  const training = await collect(getTrainingMemoryPage);
  assert.deepEqual(training.map(g => g.sourceGameId.split('/').at(-1)).sort(), ['test0001', 'test0005']);
  const clockGame = training.find(g => g.sourceGameId.endsWith('test0001'));
  assert.equal(clockGame.playerColor, 'white');
  assert.equal(training.find(g => g.sourceGameId.endsWith('test0005')).playerColor, 'black');
  assert.deepEqual(clockGame.plies.map(p => p.clockSecondsAfter), [12, 11]);
  assert.equal((await load(() => assert.fail('completed checkpoint requested more data'))).status, 'complete');
}
