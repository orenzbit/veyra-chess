import assert from 'node:assert/strict';
import { createFakeSupabase } from './lib/fake-supabase.mjs';
import { checkMemoryRefresh } from './lib/chess-memory-refresh-proof.mjs';
import { createHandler } from '../netlify/functions/chess-memory.mjs';
import { getChessMemoryStatus } from '../netlify/functions/lib/chess-memory-import.mjs';

await checkMemoryRefresh(createFakeSupabase(), 'owner');
const db = createFakeSupabase();
const username = 'linked';
const owners = ['account-one', 'account-two'];
db.seed('user_app_state', owners.map(user_id => ({ user_id, data: { usernames: { chesscom: username } } })));
db.seed('user_chess_memory_imports', owners.map(user_id => ({ user_id, username, completed: true, revision: 8,
  cursor: { beforeMonth: '2026/09' }, updated_at: '2026-09-19T14:30:00Z', lease_id: null, lease_until: null })));
const status = async user => (await getChessMemoryStatus(db, user, username)).state;
const [one, two] = await Promise.all(owners.map(status));
assert.notEqual(one.refreshKey, two.refreshKey);
const base = { rawUrl: 'https://veyra.test/api/chess-memory', headers: { origin: 'https://veyra.test' } };
async function request(user, refreshKey, body = {}, event = {}) {
  const handler = createHandler({ db, sessionFor: async () => user ? { user_id: user } : null });
  return handler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'refresh', provider: 'chesscom', refreshKey, ...body }), ...event });
}
assert.equal((await request(null, one.refreshKey)).statusCode, 401);
assert.equal((await request(owners[0], one.refreshKey, {}, { headers: { origin: 'https://other.test' } })).statusCode, 403);
assert.equal((await request(owners[0], one.refreshKey, { username: 'other' })).statusCode, 409);
assert.equal((await request(owners[1], one.refreshKey, { user_id: owners[0] })).statusCode, 409);
for (const bad of [undefined, [], 'not-a-key', '0'.repeat(65)]) assert.equal((await request(owners[0], bad)).statusCode, 400);
assert.deepEqual(await status(owners[0]), one);
const accepted = await request(owners[0], one.refreshKey);
assert.equal(accepted.statusCode, 200);
const reply = JSON.parse(accepted.body);
assert.equal(reply.status, 'more');
assert.equal(reply.state.completed, false);
assert.equal(accepted.headers['cache-control'], 'no-store');
for (const field of ['user_id','revision','lease_id','last_error','refreshKey','_scan','baseline']) assert.ok(!accepted.body.includes(field));
assert.deepEqual(await status(owners[1]), two);
assert.deepEqual(JSON.parse((await request(owners[0], one.refreshKey)).body), reply);
for (const provider of ['chesscom', 'lichess']) {
  const user = 'api-' + provider;
  db.seed('user_app_state', [{ user_id: user, data: { usernames: { [provider]: username } } }]);
  const fail = async () => { throw Object.assign(new Error('private-details'), { code: 'provider_identity_conflict' }); };
  const handler = createHandler({ db, sessionFor: async () => ({ user_id: user }), importPage: fail, importLichessPage: fail });
  const rejected = await handler({ ...base, httpMethod: 'POST', body: JSON.stringify({ action: 'import', provider }) });
  assert.equal(rejected.statusCode, 409);
  assert.equal(rejected.headers['cache-control'], 'no-store');
  assert.deepEqual(JSON.parse(rejected.body), { ok: false, status: 'incomplete', error: 'provider_identity_conflict', state: null });
}
console.log('PASS: owner-scoped refresh, duplicate requests, restart, lost replies and new pages on both providers.');
