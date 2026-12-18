import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createSyncHandler, saveGameAndQueueMemory } from '../netlify/functions/sync.mjs';
import scheduledOutboxHandler, { config as outboxConfig, createHandler as createOutboxHandler } from '../netlify/functions/chess-memory-saved-outbox-hourly.mjs';
import { processSavedMemoryOutbox } from '../netlify/functions/lib/chess-memory-saved-outbox.mjs';
import { createFakeSupabase } from './lib/fake-supabase.mjs';

const USER = '00000000-0000-4000-8000-000000000001';
assert.equal(typeof scheduledOutboxHandler, 'function', 'Netlify scheduled function uses the default v2 handler export');
assert.equal(outboxConfig.schedule, '*/10 * * * *');
const pgn = '[Event "Save fixture"]\n[Date "2026.11.02"]\n[White "Oren"]\n[Black "Rival"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *';
const hashPgn = value => crypto.createHash('sha256').update(value.replace(/\s+/g, ' ')).digest('hex');
const meta = { source: 'bot', white: 'Oren', black: 'Rival', result: '*', moves: 4 };
const fake = createFakeSupabase();
fake.seed('user_app_state', [{ user_id: USER, data: { usernames: { chesscom: 'Oren' } } }]);

let memoryWriteFailed = false;
const failFirstMemoryWrite = async (path, options) => {
  if (!memoryWriteFailed && path.startsWith('user_chess_memory_games?') && options?.method === 'POST') {
    memoryWriteFailed = true;
    throw new Error('transient_failure');
  }
  return fake(path, options);
};

const syncSave = createSyncHandler({ db: failFirstMemoryWrite, sessionFor: async () => ({ user_id: USER }) });
const firstResponse = await syncSave({
  httpMethod: 'POST', rawUrl: 'https://veyra.test/api/sync',
  headers: { origin: 'https://veyra.test', 'x-nf-client-connection-ip': '192.0.2.41' },
  body: JSON.stringify({ pgn, meta }),
});
assert.equal(firstResponse.statusCode, 200);
const firstSave = JSON.parse(firstResponse.body);
assert.deepEqual(firstSave, { ok: true, memoryStatus: 'retry' }, 'source save remains successful when the immediate projection fails');
assert.equal(fake.rows('user_games').filter(row => row.user_id === USER).length, 1);
assert.equal(fake.rows('user_chess_memory_saved_outbox').filter(row => row.user_id === USER).length, 1, 'source save atomically created the durable outbox item');
assert.equal(fake.rows('user_chess_memory_saved_outbox')[0].status, 'pending');
assert.equal(fake.rows('user_chess_memory_saved_outbox')[0].last_error, 'transient_failure');

// Simulate the scheduled invocation after retry backoff, with no client request.
const retryAt = new Date(Date.parse(fake.rows('user_chess_memory_saved_outbox')[0].available_at) + 1);
const scheduled = createOutboxHandler({ db: fake, now: () => retryAt });
const scheduledResponse = await scheduled();
assert.equal(scheduledResponse.status, 200);
assert.deepEqual(await scheduledResponse.json(), { ok: true, scanned: 1, completed: 1, retried: 0, discarded: 0, busy: 0 });
assert.equal(fake.rows('user_chess_memory_saved_outbox')[0].status, 'completed');
assert.equal(fake.rows('user_chess_memory_games').length, 1);
assert.equal(fake.rows('user_chess_memory_games')[0].game_json.playedAt, null, 'save time is not fabricated as played time');
assert.equal(fake.rows('user_chess_memory_games')[0].game_json.timeClass, null, 'time class stays unknown');
const botAlias = fake.rows('user_chess_memory_aliases').find(row => row.source === 'saved');
assert.equal(botAlias.training_eligible, false);
assert.equal(botAlias.provider_verified, false);
assert.equal(botAlias.training_exclusion_reason, 'bot_practice');

// A replay at the 500-row cap is idempotent; a genuinely new source stays capped.
const CAP_USER = '00000000-0000-4000-8000-000000000002';
const capDb = createFakeSupabase();
capDb.seed('user_app_state', [{ user_id: CAP_USER, data: { usernames: { chesscom: 'Oren' } } }]);
for (let index = 0; index < 500; index++) {
  const currentPgn = index === 0 ? pgn : `${pgn}\n[Event "padding ${index}"]`;
  const currentHash = hashPgn(currentPgn);
  capDb.seed('user_games', [{ id: `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`, user_id: CAP_USER, pgn: currentPgn, pgn_hash: currentHash, meta }]);
}
const capSync = createSyncHandler({ db: capDb, sessionFor: async () => ({ user_id: CAP_USER }) });
const capRetryResponse = await capSync({
  httpMethod: 'POST', rawUrl: 'https://veyra.test/api/sync',
  headers: { origin: 'https://veyra.test', 'x-nf-client-connection-ip': '192.0.2.42' },
  body: JSON.stringify({ pgn, meta }),
});
assert.equal(capRetryResponse.statusCode, 200, 'identical normal sync resubmission is checked before the account cap');
assert.equal(capDb.rows('user_games').filter(row => row.user_id === CAP_USER).length, 500);
assert.equal(capDb.rows('user_chess_memory_games').length, 1);
const newPgn = pgn.replace('1. e4 e5 2. Nf3 Nc6 *', '1. d4 d5 2. c4 e6 *');
const cappedNewResponse = await capSync({
  httpMethod: 'POST', rawUrl: 'https://veyra.test/api/sync',
  headers: { origin: 'https://veyra.test', 'x-nf-client-connection-ip': '192.0.2.43' },
  body: JSON.stringify({ pgn: newPgn, meta }),
});
assert.equal(cappedNewResponse.statusCode, 409);
assert.equal(JSON.parse(cappedNewResponse.body).error, 'game_limit');
assert.equal(capDb.rows('user_games').filter(row => row.user_id === CAP_USER).length, 500);

// The database transaction serializes distinct admissions for one owner at the cap boundary.
const RACE_USER = '00000000-0000-4000-8000-000000000005';
const raceDb = createFakeSupabase();
raceDb.seed('user_app_state', [{ user_id: RACE_USER, data: { usernames: { chesscom: 'Oren' } } }]);
for (let index = 0; index < 499; index++) {
  const oldPgn = `${pgn}\n[Event "race padding ${index}"]`;
  raceDb.seed('user_games', [{ id: `40000000-0000-4000-8000-${String(index).padStart(12, '0')}`, user_id: RACE_USER, pgn: oldPgn, pgn_hash: hashPgn(oldPgn), meta }]);
}
const distinctA = pgn.replace('1. e4 e5 2. Nf3 Nc6 *', '1. Nf3 d5 2. g3 Nf6 *');
const distinctB = pgn.replace('1. e4 e5 2. Nf3 Nc6 *', '1. b3 e5 2. Bb2 Nc6 *');
const race = await Promise.all([
  saveGameAndQueueMemory({ db: raceDb, userId: RACE_USER, pgn: distinctA, pgnHash: hashPgn(distinctA), meta }),
  saveGameAndQueueMemory({ db: raceDb, userId: RACE_USER, pgn: distinctB, pgnHash: hashPgn(distinctB), meta }),
]);
assert.deepEqual(race.map(result => result.status).sort(), ['game_limit', 'saved']);
assert.equal(raceDb.rows('user_games').filter(row => row.user_id === RACE_USER).length, 500);

// Concurrent identical requests at capacity share one source ID and one outbox job.
const DUPLICATE_USER = '00000000-0000-4000-8000-000000000006';
const duplicateDb = createFakeSupabase();
duplicateDb.seed('user_app_state', [{ user_id: DUPLICATE_USER, data: { usernames: { chesscom: 'Oren' } } }]);
for (let index = 0; index < 499; index++) {
  const oldPgn = `${pgn}\n[Event "duplicate padding ${index}"]`;
  duplicateDb.seed('user_games', [{ id: `50000000-0000-4000-8000-${String(index).padStart(12, '0')}`, user_id: DUPLICATE_USER, pgn: oldPgn, pgn_hash: hashPgn(oldPgn), meta }]);
}
const duplicateRace = await Promise.all([
  saveGameAndQueueMemory({ db: duplicateDb, userId: DUPLICATE_USER, pgn, pgnHash: hashPgn(pgn), meta }),
  saveGameAndQueueMemory({ db: duplicateDb, userId: DUPLICATE_USER, pgn, pgnHash: hashPgn(pgn), meta }),
]);
assert.deepEqual(duplicateRace.map(result => result.status), ['saved', 'saved']);
assert.equal(duplicateDb.rows('user_games').filter(row => row.user_id === DUPLICATE_USER).length, 500);
assert.equal(duplicateDb.rows('user_chess_memory_saved_outbox').filter(row => row.user_id === DUPLICATE_USER).length, 1);

await assert.rejects(saveGameAndQueueMemory({ db: async () => [], userId: USER, pgn, pgnHash: hashPgn(pgn), meta }), /source_save_not_confirmed/, 'an empty RPC response is not misreported as the capacity limit');

// Deleting and readding identical source text gets a fresh outbox key and adds an alias to existing memory.
const priorRow = fake.rows('user_games')[0];
fake.tables.user_games = fake.rows('user_games').filter(row => row.id !== priorRow.id);
const reread = await saveGameAndQueueMemory({ db: fake, userId: USER, pgn, pgnHash: hashPgn(pgn), meta });
assert.equal(reread.status, 'saved');
assert.equal(fake.rows('user_games').filter(row => row.user_id === USER).length, 1);
assert.equal(fake.rows('user_chess_memory_games').length, 1, 'readding identical PGN does not create duplicate memory');
assert.equal(fake.rows('user_chess_memory_aliases').filter(row => row.user_id === USER && row.source === 'saved').length, 2);

// Legacy saved rows without a queue receipt can be repaired by the same normal sync replay.
const LEGACY_USER = '00000000-0000-4000-8000-000000000003';
const legacyDb = createFakeSupabase();
legacyDb.seed('user_app_state', [{ user_id: LEGACY_USER, data: { usernames: { chesscom: 'Oren' } } }]);
legacyDb.seed('user_games', [{ id: '20000000-0000-4000-8000-000000000001', user_id: LEGACY_USER, pgn, pgn_hash: hashPgn(pgn), meta }]);
legacyDb.tables.user_chess_memory_saved_outbox = [];
const legacyRetry = await saveGameAndQueueMemory({ db: legacyDb, userId: LEGACY_USER, pgn, pgnHash: hashPgn(pgn), meta });
assert.equal(legacyRetry.status, 'saved');
assert.equal(legacyDb.rows('user_chess_memory_saved_outbox').length, 1);
assert.equal(legacyDb.rows('user_chess_memory_saved_outbox')[0].status, 'completed');

// Active leases are filtered out before the bounded page, so they cannot starve a due row.
const STARVE_USER = '00000000-0000-4000-8000-000000000004';
const starveDb = createFakeSupabase();
starveDb.seed('user_app_state', [{ user_id: STARVE_USER, data: { usernames: { chesscom: 'Oren' } } }]);
const now = new Date(Date.now() + 5000);
for (let index = 0; index < 7; index++) {
  starveDb.seed('user_chess_memory_saved_outbox', [{
    user_id: STARVE_USER, source_game_id: `30000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    pgn_hash: String(index).padStart(64, '0'), status: 'processing', attempts: 1,
    available_at: now.toISOString(), lease_id: '00000000-0000-4000-8000-000000000099', lease_until: new Date(now.getTime() + 120000).toISOString(),
  }]);
}
const eligiblePgn = pgn.replace('1. e4 e5 2. Nf3 Nc6 *', '1. c4 e5 2. Nc3 Nf6 *');
const eligibleHash = hashPgn(eligiblePgn);
await starveDb('rpc/save_user_game_with_limit', { method: 'POST', body: JSON.stringify({ p_user_id: STARVE_USER, p_pgn_hash: eligibleHash, p_pgn: eligiblePgn, p_meta: meta }) });
const eligibleRow = starveDb.rows('user_chess_memory_saved_outbox').find(row => row.status === 'pending');
assert.ok(eligibleRow);
const bounded = await processSavedMemoryOutbox({ db: starveDb, now, batchLimit: 1 });
assert.deepEqual(bounded, { scanned: 1, completed: 1, retried: 0, discarded: 0, busy: 0 });
assert.equal(starveDb.rows('user_chess_memory_saved_outbox').find(row => row.source_game_id === eligibleRow.source_game_id).status, 'completed');
console.log('PASS: saved-game outbox atomicity, scheduled retry, cap idempotence, delete/readd, bot exclusion and lease-safe bounded processing.');
