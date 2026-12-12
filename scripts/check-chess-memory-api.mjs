import assert from 'node:assert/strict';
import { createHandler } from '../netlify/functions/chess-memory.mjs';
import { createFakeSupabase } from './lib/fake-supabase.mjs';

const calls = [];
const ownerBoundDb = async (path) => {
  calls.push(['db', path]);
  if (String(path).startsWith('user_app_state?')) {
    assert.match(String(path), /select=chesscom%3Adata-%3Eusernames-%3E%3Echesscom/);
    return [{ chesscom: 'SavedAccount' }];
  }
  return [];
};
const internalState = {
  username: 'oren', cursor: { beforeMonth: '2026/09' }, completed: false, revision: 12,
  lease_id: 'internal-lease', lease_until: new Date(Date.now() + 60000).toISOString(),
  games_seen: 20, games_added: 18, games_duplicate: 2, games_unverified: 0,
};
const handler = createHandler({
  sessionFor: async () => ({ user_id: 'owner-uuid' }),
  db: ownerBoundDb,
  readStatus: async (_db, userId, username) => {
    calls.push(['status', userId, username]);
    return { state: { username, completed: false, cursor: {}, games_seen: 0, games_added: 0, games_duplicate: 0, games_unverified: 0 } };
  },
  importPage: async ({ userId, username }) => {
    calls.push(['import', userId, username]);
    return { status: 'more', state: internalState, added: 3, duplicates: 1, unverified: 0, pageGames: 4 };
  },
  ingestLocalPage: async ({ userId, source }) => {
    calls.push(['local', userId, source]);
    return { status: 'more', state: { source, cursor: { afterId: 'saved-id' }, completed: false }, added: 1, duplicates: 0, unverified: 0, excluded: 0, decisionsAdded: 4 };
  },
  readLocalStatus: async (_db, userId, source) => {
    calls.push(['local-status', userId, source]);
    return { state: { source, cursor: {}, completed: false, gamesSeen: 1 } };
  },
});
const base = { rawUrl: 'https://veyra.test/api/chess-memory', headers: { origin: 'https://veyra.test' } };
const mismatchedGet = await handler({ ...base, httpMethod: 'GET', queryStringParameters: { username: 'ForgedAccount' } });
assert.equal(mismatchedGet.statusCode, 409);
assert.equal(JSON.parse(mismatchedGet.body).error, 'provider_account_mismatch');
assert.equal(calls.some(call => call[0] === 'status'), false, 'mismatched status username is rejected before the import state is read');
const get = await handler({ ...base, httpMethod: 'GET', queryStringParameters: { username: 'savedaccount' } });
assert.equal(get.statusCode, 200);
assert.deepEqual(calls.find(call => call[0] === 'status'), ['status', 'owner-uuid', 'SavedAccount']);
const mismatchedPost = await handler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'import', username: 'ForgedAccount' }) });
assert.equal(mismatchedPost.statusCode, 409);
assert.equal(JSON.parse(mismatchedPost.body).error, 'provider_account_mismatch');
assert.equal(calls.some(call => call[0] === 'import'), false, 'mismatched import username cannot reach the provider importer');
const invalidPost = await handler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'import', username: 123 }) });
assert.equal(invalidPost.statusCode, 400);
assert.equal(JSON.parse(invalidPost.body).error, 'bad_username');
assert.equal(calls.some(call => call[0] === 'import'), false, 'non-string import username cannot reach the provider importer');
const post = await handler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'import', username: 'savedaccount' }) });
assert.equal(post.statusCode, 200);
assert.deepEqual(calls.find(call => call[0] === 'import'), ['import', 'owner-uuid', 'SavedAccount']);
const payload = JSON.parse(post.body);
assert.equal(payload.state.username, 'oren');
assert.equal(payload.state.busy, true);
assert.equal(payload.added, 3);
for (const key of ['user_id', 'revision', 'lease_id', 'lease_until', 'last_error']) assert.ok(!(key in payload.state), `internal ${key} omitted`);
const busyHandler = createHandler({ sessionFor: async () => ({ user_id: 'owner-uuid' }), db: ownerBoundDb, importPage: async () => ({ status: 'busy', state: internalState }) });
const busy = await busyHandler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'import', username: 'SavedAccount' }) });
assert.equal(busy.statusCode, 202);
assert.equal(JSON.parse(busy.body).state.busy, true);
const localPost = await handler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'ingest-local', source: 'dna', userId: 'attacker-uuid' }) });
assert.equal(localPost.statusCode, 200);
assert.deepEqual(calls.at(-1), ['local', 'owner-uuid', 'dna'], 'local ingest binds the account to the authenticated session');
assert.equal(JSON.parse(localPost.body).decisionsAdded, 4);
const localGet = await handler({ ...base, httpMethod: 'GET', queryStringParameters: { source: 'saved', userId: 'attacker-uuid' } });
assert.equal(localGet.statusCode, 200);
assert.deepEqual(calls.at(-1), ['local-status', 'owner-uuid', 'saved']);
const memoryQueries = [];
const memoryDb = createFakeSupabase();
const memoryReader = createHandler({ sessionFor: async () => ({ user_id: 'owner-uuid' }), db: async (path, options) => { memoryQueries.push({ path: String(path), body: options?.body || null }); return memoryDb(path, options); } });
const memoryBase = { ...base, headers: { ...base.headers, 'x-nf-client-connection-ip': 'memory-paging-test' } };
const historyRead = await memoryReader({ ...memoryBase, httpMethod: 'GET', queryStringParameters: { action: 'memory-history', identityKey: 'owner-game', plyAfter: '100', plyLimit: '100', userId: 'attacker-uuid' } });
assert.equal(historyRead.statusCode, 200);
const ownerBoundQuery = query => query.path.includes('user_id=eq.owner-uuid') || query.body && JSON.parse(query.body).user_id === 'owner-uuid';
assert.ok(memoryQueries.length > 0 && memoryQueries.every(ownerBoundQuery), 'history paging binds every DB read to the authenticated owner');
assert.equal(JSON.parse(historyRead.body).games.length, 0);
const badPlyCursor = await memoryReader({ ...memoryBase, httpMethod: 'GET', queryStringParameters: { action: 'memory-history', plyAfter: '-1' } });
assert.equal(badPlyCursor.statusCode, 400, 'negative per-game cursor is rejected');
const backfillPost = await memoryReader({ ...memoryBase, httpMethod: 'POST', body: JSON.stringify({ action: 'backfill-plies', userId: 'attacker-uuid' }) });
assert.equal(backfillPost.statusCode, 200);
assert.ok(memoryQueries.every(ownerBoundQuery), 'backfill ignores a caller-supplied owner id');
const forbidden = await handler({ ...base, httpMethod: 'POST', headers: {}, body: JSON.stringify({ action: 'import', username: 'Oren' }) });
assert.equal(forbidden.statusCode, 403);
const unlinkedHandler = createHandler({
  sessionFor: async () => ({ user_id: 'owner-uuid' }),
  db: async () => [],
  importPage: async () => { throw new Error('must not import an arbitrary request username'); },
});
const unlinked = await unlinkedHandler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'import', username: 'ForgedAccount' }) });
assert.equal(unlinked.statusCode, 409);
assert.equal(JSON.parse(unlinked.body).error, 'provider_account_not_linked');
const lichessCalls = [];
const lichessHandler = createHandler({
  sessionFor: async () => ({ user_id: 'owner-uuid' }),
  db: async path => {
    lichessCalls.push(['db', String(path)]);
    if (String(path).startsWith('user_app_state?')) {
      assert.match(String(path), /lichess%3Adata-%3Eusernames-%3E%3Elichess/);
      return [{ lichess: 'FixtureUser' }];
    }
    return [];
  },
  importLichessPage: async ({ userId, username }) => {
    lichessCalls.push(['import', userId, username]);
    return { status: 'more', state: { username: username.toLowerCase(), cursor: { createdAt: 1000, id: 'Game0001' }, completed: false, revision: 2, lease_id: 'private', games_seen: 2 }, added: 2 };
  },
  readLichessStatus: async (_db, userId, username) => ({ state: { username, cursor: {}, completed: false, games_seen: 0 } }),
});
const badLichess = await lichessHandler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'import', provider: 'lichess', username: 'other' }) });
assert.equal(badLichess.statusCode, 409);
assert.equal(JSON.parse(badLichess.body).error, 'provider_account_mismatch');
assert.equal(lichessCalls.some(call => call[0] === 'import'), false, 'provider mismatch is rejected before importing');
const goodLichess = await lichessHandler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'import', provider: 'lichess' }) });
assert.equal(goodLichess.statusCode, 200);
assert.deepEqual(lichessCalls.find(call => call[0] === 'import'), ['import', 'owner-uuid', 'FixtureUser']);
const lichessPayload = JSON.parse(goodLichess.body);
assert.equal(lichessPayload.state.provider, 'lichess');
assert.equal(lichessPayload.state.username, 'fixtureuser');
assert.ok(!('lease_id' in lichessPayload.state));
const incompleteLichessHandler = createHandler({
  sessionFor: async () => ({ user_id: 'owner-uuid' }),
  db: async path => String(path).startsWith('user_app_state?') ? [{ lichess: 'FixtureUser' }] : [],
  importLichessPage: async () => { throw Object.assign(new Error('timestamp_tie_overflow'), { code: 'timestamp_tie_overflow' }); },
  readLichessStatus: async () => ({ state: { provider: 'lichess', username: 'fixtureuser', cursor: { createdAt: 1000, id: 'Game0001' }, completed: false, gamesSeen: 3, gamesAdded: 0, gamesDuplicate: 0, gamesUnverified: 0, updatedAt: null, busy: false } }),
});
const incomplete = await incompleteLichessHandler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'import', provider: 'lichess' }) });
assert.equal(incomplete.statusCode, 409);
assert.deepEqual(JSON.parse(incomplete.body), { ok: false, status: 'incomplete', error: 'timestamp_tie_overflow',
  state: { provider: 'lichess', username: 'fixtureuser', cursor: { createdAt: 1000, id: 'Game0001' }, completed: false, gamesSeen: 3, gamesAdded: 0, gamesDuplicate: 0, gamesUnverified: 0, updatedAt: null, busy: false } });
const timeoutLichessHandler = createHandler({
  sessionFor: async () => ({ user_id: 'owner-uuid' }),
  db: async path => String(path).startsWith('user_app_state?') ? [{ lichess: 'FixtureUser' }] : [],
  importLichessPage: async () => { throw Object.assign(new Error('provider_timeout'), { code: 'provider_timeout' }); },
  readLichessStatus: async () => ({ state: { provider: 'lichess', username: 'fixtureuser', cursor: { createdAt: 1000, id: 'Game0001' }, completed: false, gamesSeen: 3, gamesAdded: 2, gamesDuplicate: 1, gamesUnverified: 0, updatedAt: null, busy: false } }),
});
const timeout = await timeoutLichessHandler({ ...base, headers: { ...base.headers, 'x-nf-client-connection-ip': 'lichess-timeout-test' }, httpMethod: 'POST', body: JSON.stringify({ action: 'import', provider: 'lichess' }) });
assert.equal(timeout.statusCode, 503);
assert.deepEqual(JSON.parse(timeout.body), { ok: false, status: 'retryable', error: 'provider_timeout',
  state: { provider: 'lichess', username: 'fixtureuser', cursor: { createdAt: 1000, id: 'Game0001' }, completed: false, gamesSeen: 3, gamesAdded: 2, gamesDuplicate: 1, gamesUnverified: 0, updatedAt: null, busy: false } });
console.log('PASS: chess memory authenticated API DTO, owner binding, linked-provider username binding, origin checks.');
