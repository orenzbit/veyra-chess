import assert from 'node:assert/strict';
import { createHandler } from '../netlify/functions/chess-memory.mjs';

const calls = [];
const internalState = {
  username: 'oren', cursor: { beforeMonth: '2026/09' }, completed: false, revision: 12,
  lease_id: 'internal-lease', lease_until: new Date(Date.now() + 60000).toISOString(),
  games_seen: 20, games_added: 18, games_duplicate: 2, games_unverified: 0,
};
const handler = createHandler({
  sessionFor: async () => ({ user_id: 'owner-uuid' }),
  db: async () => [],
  readStatus: async (_db, userId, username) => {
    calls.push(['status', userId, username]);
    return { state: { username, completed: false, cursor: {}, games_seen: 0, games_added: 0, games_duplicate: 0, games_unverified: 0 } };
  },
  importPage: async ({ userId, username }) => {
    calls.push(['import', userId, username]);
    return { status: 'more', state: internalState, added: 3, duplicates: 1, unverified: 0, pageGames: 4 };
  },
});
const base = { rawUrl: 'https://veyra.test/api/chess-memory', headers: { origin: 'https://veyra.test' } };
const get = await handler({ ...base, httpMethod: 'GET', queryStringParameters: { username: 'Oren' } });
assert.equal(get.statusCode, 200);
assert.deepEqual(calls[0], ['status', 'owner-uuid', 'Oren']);
const post = await handler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'import', username: 'Oren' }) });
assert.equal(post.statusCode, 200);
assert.deepEqual(calls[1], ['import', 'owner-uuid', 'Oren']);
const payload = JSON.parse(post.body);
assert.equal(payload.state.username, 'oren');
assert.equal(payload.state.busy, true);
assert.equal(payload.added, 3);
for (const key of ['user_id', 'revision', 'lease_id', 'lease_until', 'last_error']) assert.ok(!(key in payload.state), `internal ${key} omitted`);
const busyHandler = createHandler({ sessionFor: async () => ({ user_id: 'owner-uuid' }), importPage: async () => ({ status: 'busy', state: internalState }) });
const busy = await busyHandler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'import', username: 'Oren' }) });
assert.equal(busy.statusCode, 202);
assert.equal(JSON.parse(busy.body).state.busy, true);
const forbidden = await handler({ ...base, httpMethod: 'POST', headers: {}, body: JSON.stringify({ action: 'import', username: 'Oren' }) });
assert.equal(forbidden.statusCode, 403);
console.log('PASS: chess memory authenticated API DTO, owner binding, origin checks.');
