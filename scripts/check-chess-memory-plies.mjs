import assert from 'node:assert/strict';
import { createFakeSupabase } from './lib/fake-supabase.mjs';
import { checkPhaseReads } from './lib/chess-memory-phase-proof.mjs';
import { backfillPlyPage, extractPlyFacts, getMemoryHistoryPage, getTrainingMemoryPage, memoryPhase } from '../netlify/functions/lib/chess-memory-plies.mjs';

const standard = `[Event "Ply facts"]\n[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e5 *`;
const blackToMove = `[Event "Black to move"]\n[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/8/4K3 b - - 0 1"]\n[White "A"]\n[Black "B"]\n[Result "*"]\n\n1... Ke7 *`;
const promotion = `[Event "Promotion"]\n[SetUp "1"]\n[FEN "4k3/P7/8/8/8/8/8/4K3 w - - 0 1"]\n[Result "*"]\n\n1. a8=Q+ Kf7 *`;
const enPassant = `[Event "En passant"]\n[SetUp "1"]\n[FEN "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2"]\n[Result "*"]\n\n2. exd6 Kf7 *`;
assert.deepEqual(extractPlyFacts(standard).map(row => [row.fen_before.split(' ')[1], row.played_uci, row.mover_color]), [
  ['w', 'e2e4', 'w'], ['b', 'e7e5', 'b'],
]);
assert.deepEqual(extractPlyFacts(blackToMove).map(row => [row.fen_before.split(' ')[1], row.played_uci, row.mover_color]), [['b', 'e8e7', 'b']]);
assert.equal(extractPlyFacts(promotion)[0].played_uci, 'a7a8q');
assert.equal(extractPlyFacts(enPassant)[0].played_uci, 'e5d6');
assert.equal(extractPlyFacts(standard.replace('[Result "*"]', '[Variant "Chess960"]')), null, 'variant PGNs never get standard-chess move facts');
assert.equal(extractPlyFacts('not a legal PGN'), null);

const owner = 'ply-owner';
assert.equal(memoryPhase('r3k2n/8/8/8/8/8/8/R3K2N b - - 0 1'), 'endgame', '16 points');
assert.equal(memoryPhase('r3k2n/8/8/8/8/8/8/Q3K3 b - - 0 12'), 'opening', '17 points');
assert.equal(memoryPhase('r3k2n/8/8/8/8/8/8/Q3K3 w - - 0 13'), 'middlegame');
for (const bad of [null, '', 'not a FEN', '4k3/8/8/8/8/8/8/8 b - - 0 1',
  '4k3/8/8/9/8/8/8/4K3 b - - 0 1', '4k3/8/8/8/8/8/8/4K3 w - - 0 0',
  '4k3/8/8/8/8/8/8/4K3 b - - 0', '4k3/8/8/8/8/8/8/4K3 x - - 0 1',
  '4k3/8/8/8/8/8/8/4K3 w - - 0 1.5']) assert.equal(memoryPhase(bad), null);
await checkPhaseReads(createFakeSupabase(), 'phase-owner');
const db = createFakeSupabase();
db.seed('user_chess_memory_games', [
  { user_id: owner, identity_key: 'legacy-valid', provider: 'saved', fingerprint: 'a'.repeat(64), game_json: { pgn: standard } },
  { user_id: owner, identity_key: 'legacy-variant', provider: 'lichess', fingerprint: 'b'.repeat(64), game_json: { pgn: standard.replace('[Result "*"]', '[Variant "Chess960"]'), variant: 'Chess960', legalPgn: true } },
  { user_id: owner, identity_key: 'legacy-header-variant', provider: 'lichess', fingerprint: 'e'.repeat(64), game_json: { pgn: standard.replace('[Result "*"]', '[Variant "Chess960"]'), legalPgn: true } },
]);
const firstBackfill = await backfillPlyPage({ db, userId: owner, pageSize: 3, now: new Date('2026-12-08T10:00:00Z') });
assert.equal(firstBackfill.status, 'more');
const result = await backfillPlyPage({ db, userId: owner, pageSize: 3, now: new Date('2026-12-08T10:02:00Z') });
assert.equal(result.status, 'complete');
assert.equal(db.rows('user_chess_memory_plies').filter(row => row.user_id === owner && row.identity_key === 'legacy-valid').length, 2);
assert.equal(db.rows('user_chess_memory_plies').filter(row => row.user_id === owner && row.identity_key === 'legacy-variant').length, 0);
const legacy = db.rows('user_chess_memory_games').find(row => row.identity_key === 'legacy-valid');
assert.equal(legacy.game_json.legalPgn, true, 'valid legacy PGNs are marked legal after successful backfill');
assert.equal(legacy.game_json.plyFactsStatus, 'ready');
const variant = db.rows('user_chess_memory_games').find(row => row.identity_key === 'legacy-variant');
assert.equal(variant.game_json.legalPgn, true, 'unsupported variant does not get mislabeled as malformed PGN');
assert.equal(variant.game_json.plyFactsStatus, 'unsupported_variant');
const headerVariant = db.rows('user_chess_memory_games').find(row => row.identity_key === 'legacy-header-variant');
assert.equal(headerVariant.game_json.legalPgn, true);
assert.equal(headerVariant.game_json.plyFactsStatus, 'unsupported_variant', 'PGN header variant is detected for legacy rows without variant metadata');

const retryDb = createFakeSupabase();
retryDb.seed('user_chess_memory_games', [{ user_id: owner, identity_key: 'retry-legacy', provider: 'saved', fingerprint: 'd'.repeat(64), game_json: { pgn: standard } }]);
await assert.rejects(backfillPlyPage({ db: retryDb, userId: owner, pageSize: 1, now: new Date('2026-12-08T11:00:00Z'),
  afterCheckpoint: ({ phase }) => { if (phase === 'before-checkpoint') throw new Error('simulated response loss'); } }), /simulated response loss/);
assert.equal(retryDb.rows('user_chess_memory_plies').filter(row => row.identity_key === 'retry-legacy').length, 2, 'plies are durable before a lost checkpoint');
const retry = await backfillPlyPage({ db: retryDb, userId: owner, pageSize: 1, now: new Date('2026-12-08T11:02:00Z') });
assert.equal(retry.status, 'more');
const retryComplete = await backfillPlyPage({ db: retryDb, userId: owner, pageSize: 1, now: new Date('2026-12-08T11:04:00Z') });
assert.equal(retryComplete.status, 'complete');
assert.equal(retryComplete.state.gamesSeen, 1, 'only checkpointed games contribute to progress after retry');
assert.equal(retryDb.rows('user_chess_memory_plies').filter(row => row.identity_key === 'retry-legacy').length, 2, 'retry does not duplicate durable plies');

// Simulate PostgREST's default max-rows=1000 and verify both read projections page
// the joined per-ply rows instead of returning a silently truncated game.
const many = createFakeSupabase();
many.seed('user_chess_memory_games', [{ user_id: owner, identity_key: 'many', provider: 'saved', fingerprint: 'c'.repeat(64), game_json: { pgn: standard, plyCount: 1080, legalPgn: true, plyFactsStatus: 'ready' } }]);
many.seed('user_chess_memory_aliases', [{ user_id: owner, identity_key: 'many', source: 'lichess', source_game_id: 'https://lichess.org/abcdefgh', provider_verified: true, training_eligible: true }]);
many.seed('user_chess_memory_plies', Array.from({ length: 1080 }, (_, ply_index) => ({ user_id: owner, identity_key: 'many', ply_index, fen_before: 'fen-' + ply_index, played_uci: 'e2e4', mover_color: ply_index % 2 ? 'b' : 'w' })));
const historyPages = [];
let historyPage = await getMemoryHistoryPage(many, owner, { plyLimit: 100 });
historyPages.push(...historyPage.games[0].plies);
assert.equal(historyPage.games[0].pliesComplete, false);
assert.ok(Buffer.byteLength(JSON.stringify(historyPage)) < 150_000, 'one response stays bounded to 100 plies');
for (let offset = historyPage.games[0].nextPlyOffset; offset !== null;) {
  historyPage = await getMemoryHistoryPage(many, owner, { identityKey: 'many', plyAfter: offset, plyLimit: 100 });
  historyPages.push(...historyPage.games[0].plies);
  offset = historyPage.games[0].nextPlyOffset;
}
assert.equal(historyPages.length, 1080);
let training = await getTrainingMemoryPage(many, owner, { plyLimit: 100 });
const trainingPlies = [...training.games[0].plies];
assert.equal(training.games[0].pliesComplete, false);
for (let offset = training.games[0].nextPlyOffset; offset !== null;) {
  training = await getTrainingMemoryPage(many, owner, { identityKey: 'many', plyAfter: offset, plyLimit: 100 });
  trainingPlies.push(...training.games[0].plies);
  offset = training.games[0].nextPlyOffset;
}
assert.equal(trainingPlies.length, 1080);
assert.equal(training.games[0].trainingEligible, true);
assert.equal((await getMemoryHistoryPage(many, 'different-owner')).games.length, 0);
many.seed('user_chess_memory_aliases', [{ user_id: owner, identity_key: 'many', source: 'saved', source_game_id: 'bot-practice', training_exclusion_reason: 'bot_practice' }]);
assert.equal((await getMemoryHistoryPage(many, owner)).games[0].botPractice, true);
assert.equal((await getTrainingMemoryPage(many, owner)).games.length, 0, 'bot-practice alias excludes the game from training projection');

// A requested ply page keeps every engine observation for its plies, even
// past the old five-observation display cap, and does not read other plies.
const observationsDb = createFakeSupabase();
observationsDb.seed('user_chess_memory_games', [{ user_id: owner, identity_key: 'observations', provider: 'saved', fingerprint: 'f'.repeat(64), game_json: { pgn: standard, plyCount: 2, legalPgn: true, plyFactsStatus: 'ready' } }]);
observationsDb.seed('user_chess_memory_plies', [0, 1].map(ply_index => ({ user_id: owner, identity_key: 'observations', ply_index, fen_before: 'fen-' + ply_index, played_uci: 'e2e4', mover_color: ply_index % 2 ? 'b' : 'w' })));
observationsDb.seed('user_chess_memory_decisions', Array.from({ length: 7 }, (_, index) => ({ user_id: owner, identity_key: 'observations', engine_version: 'engine-' + index, analysis_schema_version: 1, ply_index: 0, classification: 'best' })));
const observationPage = await getMemoryHistoryPage(observationsDb, owner, { identityKey: 'observations', plyAfter: 0, plyLimit: 1 });
assert.equal(observationPage.games[0].plies[0].engineObservations.length, 7, 'all engine observations for the requested ply are returned');
assert.equal(observationPage.nextCursor, null, 'keyed reads use nextPlyOffset, not a repeated game cursor');
assert.equal((await getMemoryHistoryPage(observationsDb, owner, { identityKey: 'missing-key', plyAfter: 1 })).nextCursor, null, 'a missing keyed game terminates instead of echoing its key forever');
assert.equal((await getMemoryHistoryPage(observationsDb, owner, { plyAfter: 1, plyLimit: 1 })).games[0].plies[0].plyIndex, 0, 'ply offsets without a game key normalize to the first page');
assert.ok(observationsDb.log.filter(row => row.table === 'user_chess_memory_plies' || row.table === 'user_chess_memory_decisions').every(row => row.query.includes('ply_index=gte.0') && row.query.includes('ply_index=lt.1')), 'joined rows are limited to the requested ply page');
assert.ok(observationsDb.log.some(row => row.table === 'user_chess_memory_decisions' && row.query.includes('engine_version.asc,analysis_schema_version.asc')), 'decision pagination has the full primary-key tie breaker');
observationsDb.seed('user_chess_memory_decisions', Array.from({ length: 1001 }, (_, index) => ({ user_id: owner, identity_key: 'observations', engine_version: 'bulk-' + String(index).padStart(4, '0'), analysis_schema_version: 1, ply_index: 0, classification: 'best' })));
const bulkObservationPage = await getMemoryHistoryPage(observationsDb, owner, { identityKey: 'observations', plyAfter: 0, plyLimit: 1 });
assert.equal(bulkObservationPage.games[0].plies[0].engineObservations.length, 1008, 'PostgREST paging preserves all observations above the 1000-row cap');

// An exclusion arriving between the candidate scan and final projection must
// not be overwritten to eligible in the response.
const raceDb = createFakeSupabase();
raceDb.seed('user_chess_memory_games', ['a-race', 'b-race', 'c-race'].map(identity_key => ({ user_id: owner, identity_key, provider: 'saved', fingerprint: identity_key.repeat(4), game_json: { pgn: standard, plyCount: 2, legalPgn: true, plyFactsStatus: 'ready' } })));
raceDb.seed('user_chess_memory_aliases', ['a-race', 'b-race', 'c-race'].map(identity_key => ({ user_id: owner, identity_key, source: 'lichess', source_game_id: identity_key, provider_verified: true, training_eligible: true })));
raceDb.seed('user_chess_memory_plies', ['a-race', 'b-race', 'c-race'].flatMap(identity_key => [0, 1].map(ply_index => ({ user_id: owner, identity_key, ply_index, fen_before: 'fen-' + ply_index, played_uci: 'e2e4', mover_color: ply_index % 2 ? 'b' : 'w' }))));
let eligibilityReads = 0;
const raceReader = async (path, options) => {
  if (path === 'rpc/get_user_chess_memory_alias_flags' && ++eligibilityReads === 2) {
    raceDb.seed('user_chess_memory_aliases', [{ user_id: owner, identity_key: 'a-race', source: 'saved', source_game_id: 'new-practice-alias', training_exclusion_reason: 'bot_practice' }]);
  }
  return raceDb(path, options);
};
const racePage = await getTrainingMemoryPage(raceReader, owner);
assert.deepEqual(racePage.games.map(game => game.identityKey), ['b-race'], 'late-arriving bot-practice alias excludes a-race without skipping b-race');
assert.equal(racePage.nextCursor, 'b-race');
assert.deepEqual((await getTrainingMemoryPage(raceDb, owner, { after: racePage.nextCursor })).games.map(game => game.identityKey), ['c-race'], 'the next eligible game remains reachable after the late veto');
const partialDb = createFakeSupabase();
partialDb.seed('user_chess_memory_games', [{ user_id: owner, identity_key: 'partial', provider: 'saved', fingerprint: 'p'.repeat(64), game_json: { pgn: standard, plyCount: 2, legalPgn: true, plyFactsStatus: 'pending' } }]);
partialDb.seed('user_chess_memory_aliases', [{ user_id: owner, identity_key: 'partial', source: 'lichess', source_game_id: 'partial-source', provider_verified: true, training_eligible: true }]);
partialDb.seed('user_chess_memory_plies', [{ user_id: owner, identity_key: 'partial', ply_index: 0, fen_before: 'fen-0', played_uci: 'e2e4', mover_color: 'w' }]);
const partialPage = await getMemoryHistoryPage(partialDb, owner, { plyLimit: 1 });
assert.equal(partialPage.games[0].pliesReady, false, 'a full-looking first page from an incomplete projection is not marked ready');
assert.equal((await getTrainingMemoryPage(partialDb, owner, { plyLimit: 1 })).games.length, 0, 'an incomplete projection stays out of training');
const historicalDb = createFakeSupabase();
historicalDb.seed('user_chess_memory_games', [{ user_id: owner, identity_key: 'historical-complete', provider: 'saved', fingerprint: 'h'.repeat(64), game_json: { pgn: standard, plyCount: 2, legalPgn: true, plyFactsStatus: 'pending' } }]);
historicalDb.seed('user_chess_memory_aliases', [{ user_id: owner, identity_key: 'historical-complete', source: 'lichess', source_game_id: 'historical-source', provider_verified: true, training_eligible: true }]);
historicalDb.seed('user_chess_memory_plies', [0, 1].map(ply_index => ({ user_id: owner, identity_key: 'historical-complete', ply_index, fen_before: 'fen-' + ply_index, played_uci: 'e2e4', mover_color: ply_index % 2 ? 'b' : 'w' })));
assert.equal((await getTrainingMemoryPage(historicalDb, owner, { plyLimit: 1 })).games[0].pliesReady, true, 'complete historical rows remain eligible when their status marker is stale');

// Legacy rows that passed the previous PGN parser but are structurally invalid
// must not expose stale derived plies or block the following valid training row.
const malformedLegacyPgn = '[White "A"]\n[Black "B"]\n[SetUp "1"]\n[Result "*"]\n\n1. e4 e5 *';
const quarantineDb = createFakeSupabase();
quarantineDb.seed('user_chess_memory_games', [
  { user_id: owner, identity_key: 'a-invalid-legacy', provider: 'saved', fingerprint: 'i'.repeat(64), game_json: { pgn: malformedLegacyPgn, plyCount: 2, legalPgn: true, plyFactsStatus: 'ready' } },
  { user_id: owner, identity_key: 'b-valid-legacy', provider: 'saved', fingerprint: 'v'.repeat(64), game_json: { pgn: standard, plyCount: 2, legalPgn: true, plyFactsStatus: 'ready' } },
]);
quarantineDb.seed('user_chess_memory_aliases', ['a-invalid-legacy', 'b-valid-legacy'].map(identity_key => ({ user_id: owner, identity_key, source: 'chesscom', source_game_id: identity_key, provider_verified: true, training_eligible: true })));
const validLegacyFacts = extractPlyFacts(standard);
quarantineDb.seed('user_chess_memory_plies', ['a-invalid-legacy', 'b-valid-legacy'].flatMap(identity_key => validLegacyFacts.map(fact => ({ user_id: owner, identity_key, ...fact }))));
const quarantinedDto = (await getMemoryHistoryPage(quarantineDb, owner, { identityKey: 'a-invalid-legacy' })).games[0];
assert.equal(quarantinedDto.legalPgn, false, 'malformed legacy row is presented as unverified');
assert.equal(quarantinedDto.trainingEligible, false, 'stale eligible aliases cannot make malformed legacy PGN trainable');
assert.equal(quarantinedDto.plies.length, 0, 'stale legacy plies are hidden without deleting source or derived data');
const quarantinePage = await getTrainingMemoryPage(quarantineDb, owner);
assert.deepEqual(quarantinePage.games.map(game => game.identityKey), ['b-valid-legacy'], 'invalid legacy row does not block a following valid training row');
assert.equal(quarantinePage.needsBackfill, false, 'malformed legacy PGN is excluded before the backfill gate');
assert.equal(quarantineDb.rows('user_chess_memory_games').find(row => row.identity_key === 'a-invalid-legacy').game_json.pgn, malformedLegacyPgn, 'quarantine leaves the original PGN intact');
console.log('PASS: exact standard/black-to-move facts, variant exclusion, legacy backfill status, owner isolation, and >1000-row history/training reads.');
