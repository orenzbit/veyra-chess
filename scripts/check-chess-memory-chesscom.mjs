import assert from 'node:assert/strict';
import { createFakeSupabase } from './lib/fake-supabase.mjs';
import { checkChessComRetry } from './lib/chess-memory-chesscom-retry.mjs';
import { createHandler } from '../netlify/functions/chess-memory.mjs';
import { importNextChessComPage } from '../netlify/functions/lib/chess-memory-import.mjs';
import { fetchChessComMemoryPage } from '../netlify/functions/lib/chess-memory-chesscom.mjs';
import { getTrainingMemoryPage } from '../netlify/functions/lib/chess-memory-plies.mjs';

const root = 'https://api.chess.com/pub/player/player/games/';
const month = root + '2026/02';
const older = root + '2026/01';
const index = { archives: [older, month] };
const owner = 'chesscom-validation';
const pgn = '[White "player"]\n[Black "opponent"]\n[Result "*"]\n\n1. e4 e5 *';
const record = n => ({ pgn, url: 'https://www.chess.com/game/live/' + n, end_time: 1000 + n });
const records = { games: [record(3), record(2)] };
const byPath = (archives = index, games = records) => async url => {
  if (url === root + 'archives') return Response.json(archives);
  if (url === month) return Response.json(games);
  if (url === older) return Response.json({ games: [record(1)] });
  throw Error('unexpected_request');
};
const load = (db, fetchImpl = byPath(), pageSize = 20) =>
  importNextChessComPage({ db, userId: owner, username: 'player', pageSize, fetchImpl });

const invalid = [
  [byPath({}), 'provider_invalid_archives'],
  [byPath(index, {}), 'provider_invalid_month'],
  [byPath(index, { games: [record(3), { uuid: 'missing' }] }), 'provider_invalid_game'],
  [byPath({ archives: [root + '2026/19'] }), 'provider_invalid_archives'],
  [byPath({ archives: ['https://api.chess.com/pub/player/stranger/games/2026/01'] }), 'provider_invalid_archives'],
  [byPath({ archives: [root + '../games/2026/01'] }), 'provider_invalid_archives'],
  [byPath(index, { games: [null] }), 'provider_invalid_game'],
  [byPath(index, { games: [{ pgn: '   ' }] }), 'provider_invalid_game'],
  [byPath(index, { games: [{ pgn, uuid: 'x'.repeat(301) }] }), 'provider_invalid_game'],
  [byPath(index, { games: [{ pgn, end_time: 'yesterday' }] }), 'provider_invalid_game'],
  [byPath(index, { games: [record(3), { ...record(3), pgn: pgn.replace('e4', 'd4') }] }), 'provider_identity_conflict'],
  [byPath(index, { games: [{ ...record(3), white: { username: 'other' } }, record(3)] }), 'provider_identity_conflict'],
  [byPath(index, { games: [record(3), { ...record(3), time_control: '900' }] }), 'provider_identity_conflict'],
  [byPath(index, { games: [record(3), { ...record(3), black: { username: 'opponent', rating: 1000 } }] }), 'provider_identity_conflict'],
  [async () => Response.json({ archives: [] }, { headers: { 'content-range': 'bytes 0-14/100' } }), 'provider_invalid_json'],
  [async () => new Response('{"archives":["private-provider-fragment"'), 'provider_invalid_json'],
  [async () => new Response('rate limited', { status: 429 }), 'rate_limited'],
  [async () => new Response(null, { status: 204 }), 'provider_invalid_json'],
];

for (const [fetchImpl, code] of invalid) {
  const db = createFakeSupabase();
  await assert.rejects(load(db, fetchImpl, 1), { code });
  const state = db.rows('user_chess_memory_imports')[0];
  assert.equal(state.completed, false);
  assert.equal(state.lease_id, null);
  assert.deepEqual(state.cursor, {});
  assert.equal(state.last_error, code);
  assert.equal(db.rows('user_chess_memory_games').length, 0);
  assert.equal((await load(db)).state.games_added, 3);
}

const db = createFakeSupabase();
const started = await load(db, byPath(), 1);
assert.equal(started.status, 'more');
const cursor = structuredClone(started.state.cursor);
await assert.rejects(load(db, byPath({ archives: [older] })), { code: 'provider_cursor_missing' });
await assert.rejects(load(db, byPath(index, { games: [] })), { code: 'provider_cursor_missing' });
await assert.rejects(load(db, byPath(index, null)), { code: 'provider_invalid_month' });
const interrupted = db.rows('user_chess_memory_imports')[0];
assert.deepEqual(interrupted.cursor, cursor);
assert.equal(interrupted.games_seen, 1);
assert.equal(interrupted.games_added, 1);
assert.equal(interrupted.lease_id, null);
assert.equal(interrupted.completed, false);
const resumed = await load(db);
assert.equal(resumed.status, 'complete');
assert.equal(resumed.state.games_seen, 3);
assert.equal(resumed.state.games_added, 3);
assert.equal(resumed.state.last_error, null);
assert.equal(db.rows('user_chess_memory_games').length, 3);
assert.equal(db.rows('user_chess_memory_plies').length, 6);
const empty = await load(createFakeSupabase(), byPath({ archives: [] }));
assert.equal(empty.status, 'complete');
assert.equal(empty.pageGames, 0);

const source = createFakeSupabase();
const sourceFacts = await load(source, byPath({ archives: [month] }, { games: [
  { ...record(4), rules: 'chess960' },
  { ...record(3), rules: 'chess', white: { username: 'different', rating: 1567 } },
  { ...record(2), rules: 'chess', pgn: '[Variant "Crazyhouse"]\n' + pgn },
  { ...record(1), rules: 'chess', white: { username: 'PLAYER', rating: 1500 },
    black: { username: 'opponent', rating: 1420 }, time_control: '600' },
] }));
assert.equal(sourceFacts.added, 4);
assert.equal(sourceFacts.unverified, 3);
assert.equal(source.rows('user_chess_memory_games').filter(row => row.game_json.trainingEligible).length, 1);
assert.equal(source.rows('user_chess_memory_games').find(row => row.source_game_id === record(4).url).game_json.variant, 'chess960');
const training = await getTrainingMemoryPage(source, owner);
assert.equal(training.games.length, 1);
assert.equal(training.games[0].sourceGameId, record(1).url);
assert.equal(training.games[0].timeControl, '600');
assert.equal(training.games[0].timeClass, null);
assert.equal(training.games[0].whiteRating, 1500);
assert.equal(training.games[0].blackRating, 1420);

const providerPage = options => fetchChessComMemoryPage({ username: 'player', ...options });
const firstBytes = Buffer.byteLength(JSON.stringify(index));
const requestBytes = firstBytes + Buffer.byteLength(JSON.stringify(records));
await assert.rejects(providerPage({ fetchImpl: byPath(), maxBytes: requestBytes - 1 }), { code: 'provider_response_too_large' });
await assert.rejects(providerPage({ fetchImpl: async () => new Response('x', { headers: { 'content-length': '8888' } }),
  maxBytes: 100 }), { code: 'provider_response_too_large' });
let sharedSignal;
await assert.rejects(providerPage({ timeoutMs: 60, fetchImpl: async (url, options) => {
  assert.equal(options.redirect, 'error');
  if (url.endsWith('/archives')) {
    sharedSignal = options.signal;
    return Response.json(index);
  }
  assert.equal(options.signal, sharedSignal);
  return new Promise((_, reject) => {
    const fallback = setTimeout(() => reject(Error('request_not_cancelled')), 2000);
    options.signal.addEventListener('abort', () => { clearTimeout(fallback); reject(options.signal.reason); }, { once: true });
  });
} }), { code: 'provider_timeout' });
assert.equal(sharedSignal.aborted, true);

const api = createHandler({
  sessionFor: async () => ({ user_id: owner }),
  db: async () => [{ chesscom: 'player' }],
  readStatus: async (_db, userId, username) => {
    assert.equal(userId, owner);
    assert.equal(username, 'player');
    return { state: { completed: false, gamesSeen: 1, cursor } };
  },
  importPage: async () => { throw Object.assign(Error('private-provider-fragment'), { code: apiError }); },
});
const event = { rawUrl: 'https://veyra.test/api/chess-memory', headers: { origin: 'https://veyra.test' },
  httpMethod: 'POST', body: JSON.stringify({ action: 'import', provider: 'chesscom' }) };
let apiError;
for (const [code, status, description] of [['provider_invalid_game', 409, 'incomplete'],
  ['provider_invalid_archives', 409, 'incomplete'], ['provider_timeout', 503, 'retryable']]) {
  apiError = code;
  const response = await api(event);
  assert.equal(response.statusCode, status);
  assert.deepEqual(JSON.parse(response.body), {
    ok: false, error: code, status: description, state: { completed: false, gamesSeen: 1, cursor },
  });
}
const fallback = createHandler({ sessionFor: async () => ({ user_id: owner }), db: async () => [{ chesscom: 'player' }],
  importPage: async () => { throw Error('provider_timeout'); },
  readStatus: async () => { throw Error('private-transport-error'); } });
assert.deepEqual(JSON.parse((await fallback(event)).body),
  { ok: false, error: 'provider_timeout', status: 'retryable', state: null });
await checkChessComRetry(createFakeSupabase(), 'retry-owner');
console.log('PASS: Chess.com malformed responses, retry, valid empty history, source rules, budget, deadline and private status.');
