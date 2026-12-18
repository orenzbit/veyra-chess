import assert from 'node:assert/strict';
import { createFakeSupabase } from './lib/fake-supabase.mjs';
import { checkLocalIdentity } from './lib/chess-memory-local-identity.mjs';
import { ENGINE_VERSION, ANALYSIS_SCHEMA_VERSION } from '../netlify/functions/chess-dna.mjs';
import { canonicalizeGame, getChessMemoryStatus, importNextChessComPage } from '../netlify/functions/lib/chess-memory-import.mjs';
import { ingestLocalHistoryPage, getLocalIngestStatus } from '../netlify/functions/lib/chess-memory-local.mjs';

const PGN = `[Event "Rated Blitz game"]\n[Site "https://www.chess.com/game/live/184658628628"]\n[Link "https://www.chess.com/game/live/184658628628"]\n[White "Oren"]\n[Black "Rival"]\n[UTCDate "2026.10.01"]\n[TimeControl "180+0"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *`;
const NOW = new Date('2026-12-04T12:00:00.000Z');
const owner = 'owner-1';
const gameId = '00000000-0000-4000-8000-000000000001';
const botId = '00000000-0000-4000-8000-000000000002';

function providerResponse(body) {
  return async () => ({ ok: true, status: 200, json: async () => body });
}

function providerFetch(inputPgns = [PGN]) {
  const pgns = Array.isArray(inputPgns) ? inputPgns : [inputPgns];
  const games = pgns.map((pgn, index) => ({
    url: /^\[Link "([^"]+)"\]/m.exec(pgn)?.[1] || `https://www.chess.com/game/live/${184658628628 + index}`,
    end_time: 1790900000 - index, pgn, time_class: 'blitz',
  }));
  return async (input) => String(input).endsWith('/games/archives')
    ? providerResponse({ archives: ['https://api.chess.com/pub/player/oren/games/2026/10'] })()
    : providerResponse({ games })();
}

function seedDna(db, userId, fingerprint, pgn = PGN) {
  db.seed('user_chess_dna_games', [{
    user_id: userId, fingerprint, engine_version: ENGINE_VERSION, analysis_schema_version: ANALYSIS_SCHEMA_VERSION,
    game_json: { pgn, date: '2026-10-01', timeClass: 'blitz', playerColor: 'white', plies: 4, analysis: { moves: [
      { index: 0, playedUci: 'e2e4', classification: 'best', whiteChanceBefore: 50, whiteChanceAfter: 52, clockSeconds: 170 },
      { index: 1, playedUci: 'e7e5', classification: 'good', whiteChanceBefore: 52, whiteChanceAfter: 51, clockSeconds: 168 },
      { index: 2, playedUci: 'g1f3', classification: 'inaccuracy', whiteChanceBefore: 51, whiteChanceAfter: 49, clockSeconds: 165, cpLoss: 12 },
      { index: 3, playedUci: 'b8c6', classification: 'mistake', whiteChanceBefore: 49, whiteChanceAfter: 52, clockSeconds: null, cpLoss: 22 },
    ] } },
  }]);
}

async function runPage(db, userId, source, afterCheckpoint) {
  return ingestLocalHistoryPage({ db, userId, source, pageSize: 2, now: NOW, afterCheckpoint });
}

// Provider first, then saved Veyra history and DNA analysis become aliases of one immutable game.
const db = createFakeSupabase();
db.seed('user_app_state', [{ user_id: owner, data: { usernames: { chesscom: 'Oren' } } }]);
await importNextChessComPage({ db, userId: owner, username: 'Oren', fetchImpl: providerFetch(), now: NOW });
db.seed('user_games', [
  { id: gameId, user_id: owner, pgn: PGN, meta: { source: 'upload' }, created_at: '2026-12-01T00:00:00Z' },
  { id: botId, user_id: owner, pgn: PGN, meta: { source: 'bot' }, created_at: '2026-12-02T00:00:00Z' },
]);
seedDna(db, owner, 'a'.repeat(64));
await assert.rejects(runPage(db, owner, 'saved', ({ phase }) => { if (phase === 'before-checkpoint') throw Error('simulate restart'); }), /simulate restart/);
assert.equal(db.rows('user_chess_memory_games').filter(row => row.user_id === owner).length, 1, 'saved provider link aliases into the existing source row before checkpoint');
for (let i = 0; i < 3; i++) if ((await runPage(db, owner, 'saved')).status === 'complete') break;
const savedStatus = (await getLocalIngestStatus(db, owner, 'saved')).state;
assert.equal(savedStatus.gamesSeen, 2);
assert.equal(savedStatus.gamesTrainingExcluded, 1, 'bot-marked local games are excluded from training counts');
assert.equal(db.rows('user_chess_memory_games').filter(row => row.user_id === owner).length, 1);
const aliases = db.rows('user_chess_memory_aliases').filter(row => row.user_id === owner);
assert.deepEqual(new Set(aliases.map(row => row.source)), new Set(['chesscom', 'saved']));
assert.equal(aliases.filter(row => row.source === 'saved' && row.training_exclusion_reason === 'bot_practice').length, 1, 'bot-marked memory remains stored but carries a training exclusion alias');
await assert.rejects(runPage(db, owner, 'dna', ({ phase }) => { if (phase === 'before-checkpoint') throw Error('DNA decisions written before checkpoint'); }), /DNA decisions written/);
assert.equal(db.rows('user_chess_memory_decisions').filter(row => row.user_id === owner).length, 4, 'DNA decisions persist before a lost checkpoint response');
let dna = await runPage(db, owner, 'dna');
assert.equal(dna.status, 'more');
assert.equal(dna.decisionsAdded, 0, 'retry does not duplicate already-persisted per-move decisions');
dna = await runPage(db, owner, 'dna');
assert.equal(dna.status, 'complete');
assert.equal((await getLocalIngestStatus(db, owner, 'dna')).state.gamesUnverified, 0, 'valid decisions remain verified after retry');
assert.equal(db.rows('user_chess_memory_games').filter(row => row.user_id === owner).length, 1, 'DNA alias joins via exact validated Chess.com link');
assert.equal(db.rows('user_chess_memory_decisions').filter(row => row.user_id === owner).length, 4);
assert.deepEqual(db.rows('user_chess_memory_decisions').filter(row => row.user_id === owner).map(row => row.played_uci), ['e2e4','e7e5','g1f3','b8c6']);
assert.deepEqual(new Set(db.rows('user_chess_memory_aliases').filter(row => row.user_id === owner).map(row => row.source)), new Set(['chesscom','saved','dna']));

// DNA first, then the provider and saved source converge on that same game identity.
const reverseOwner = 'owner-2';
db.seed('user_app_state', [{ user_id: reverseOwner, data: { usernames: { chesscom: 'Oren' } } }]);
db.seed('user_games', [{ id: '00000000-0000-4000-8000-000000000003', user_id: reverseOwner, pgn: PGN, meta: { source: 'upload' }, created_at: '2026-12-03T00:00:00Z' }]);
seedDna(db, reverseOwner, 'b'.repeat(64));
assert.equal((await runPage(db, reverseOwner, 'dna')).decisionsAdded, 4);
await runPage(db, reverseOwner, 'dna');
const beforeProvider = db.rows('user_chess_memory_games').filter(row => row.user_id === reverseOwner).length;
await importNextChessComPage({ db, userId: reverseOwner, username: 'Oren', fetchImpl: providerFetch(), now: NOW });
assert.equal(db.rows('user_chess_memory_games').filter(row => row.user_id === reverseOwner).length, beforeProvider, 'provider import resolves alias created by DNA ingest');
assert.equal((await runPage(db, reverseOwner, 'saved')).status, 'complete');
assert.equal(db.rows('user_chess_memory_games').filter(row => row.user_id === reverseOwner).length, beforeProvider, 'saved import resolves DNA/provider alias');

// Owner data stays isolated even when IDs and source PGNs match.
assert.equal((await getLocalIngestStatus(db, 'stranger', 'saved')).state, null);
assert.equal(db.rows('user_chess_memory_games').filter(row => row.user_id === 'stranger').length, 0);

// Strict PGN/analysis alignment: mismatched move records are stored as a game but yield no decisions.
const badOwner = 'owner-bad-analysis';
seedDna(db, badOwner, 'c'.repeat(64));
db.rows('user_chess_dna_games').find(row => row.user_id === badOwner).game_json.analysis.moves[0].playedUci = 'd2d4';
const bad = await runPage(db, badOwner, 'dna');
assert.equal(bad.decisionsAdded, 0);
assert.equal(bad.unverified, 1);
assert.equal(db.rows('user_chess_memory_decisions').filter(row => row.user_id === badOwner).length, 0);
assert.equal(canonicalizeGame({ provider: 'saved', pgn: 'not a legal game', sourceGameId: 'bad-id', userColor: 'w' }).gameJson.trainingEligible, false, 'illegal PGN is never eligible for training');
const variantPgn = PGN.replace('[Result "*"]', '[Variant "Chess960"]');
const variantCanonical = canonicalizeGame({ provider: 'chesscom', pgn: variantPgn, sourceGameId: 'variant-id', userColor: 'w' });
assert.equal(variantCanonical.gameJson.trainingEligible, false, 'unsupported provider variants cannot enter training');
assert.equal(variantCanonical.gameJson.plyCount, null, 'unsupported provider variants do not receive standard move facts');
const variantLocalOwner = 'owner-variant-local';
db.seed('user_games', [{ id: '00000000-0000-4000-8000-000000000005', user_id: variantLocalOwner, pgn: variantPgn, meta: { source: 'upload' }, created_at: '2026-12-03T00:00:00Z' }]);
await runPage(db, variantLocalOwner, 'saved');
assert.equal(db.rows('user_chess_memory_plies').filter(row => row.user_id === variantLocalOwner).length, 0, 'nonstandard local source is retained without failing its import page');

const divergentOwner = 'owner-divergent-link';
await importNextChessComPage({ db, userId: divergentOwner, username: 'Oren', fetchImpl: providerFetch(), now: NOW });
const divergentPgn = PGN.replace('1. e4 e5 2. Nf3 Nc6 *', '1. d4 d5 2. c4 e6 *');
db.seed('user_chess_dna_games', [{
  user_id: divergentOwner, fingerprint: 'd'.repeat(64), engine_version: ENGINE_VERSION, analysis_schema_version: ANALYSIS_SCHEMA_VERSION,
  game_json: { pgn: divergentPgn, date: '2026-10-01', timeClass: 'blitz', playerColor: 'white', plies: 4, analysis: { moves: [
    { index: 0, playedUci: 'd2d4', classification: 'best', whiteChanceBefore: 50, whiteChanceAfter: 52 },
    { index: 1, playedUci: 'd7d5', classification: 'good', whiteChanceBefore: 52, whiteChanceAfter: 51 },
    { index: 2, playedUci: 'c2c4', classification: 'inaccuracy', whiteChanceBefore: 51, whiteChanceAfter: 49 },
    { index: 3, playedUci: 'e7e6', classification: 'mistake', whiteChanceBefore: 49, whiteChanceAfter: 52 },
  ] } },
}]);
const mismatch = await runPage(db, divergentOwner, 'dna');
assert.equal(mismatch.unverified, 1, 'matching provider URL with divergent legal moves is a provenance conflict');
const divergentRows = db.rows('user_chess_memory_games').filter(row => row.user_id === divergentOwner);
assert.equal(divergentRows.length, 2, 'divergent PGN remains separate from the source-linked game');
assert.ok(divergentRows.some(row => row.game_json.provenanceWarning === 'provider_link_content_mismatch' && row.game_json.trainingEligible === false));
assert.equal(db.rows('user_chess_memory_aliases').filter(row => row.user_id === divergentOwner && row.source === 'chesscom').length, 1, 'divergent moves are not attached to the unrelated source alias');

// A local claim that reuses a provider URL cannot block the authentic provider page or its later rows.
const collisionOwner = 'owner-provider-collision';
db.seed('user_app_state', [{ user_id: collisionOwner, data: { usernames: { chesscom: 'Oren' } } }]);
const otherPgn = PGN.replace('1. e4 e5 2. Nf3 Nc6 *', '1. d4 d5 2. c4 e6 *');
db.seed('user_games', [{ id: '00000000-0000-4000-8000-000000000004', user_id: collisionOwner, pgn: otherPgn, meta: { source: 'upload' }, created_at: '2026-12-03T00:00:00Z' }]);
await runPage(db, collisionOwner, 'saved');
const laterPgn = PGN.replaceAll('184658628628', '184658628630').replace('1. e4 e5 2. Nf3 Nc6 *', '1. c4 e5 2. Nc3 Nf6 *');
const providerImport = (afterCheckpoint = null) => importNextChessComPage({
  db, userId: collisionOwner, username: 'Oren', fetchImpl: providerFetch([PGN, laterPgn]), now: NOW, pageSize: 2, afterCheckpoint,
});
await assert.rejects(providerImport(({ phase }) => { if (phase === 'before-checkpoint') throw Error('collision checkpoint lost'); }), /collision checkpoint lost/);
const collision = await providerImport();
assert.equal(collision.status, 'complete', 'a link-content collision does not poison the import page');
const collisionStatus = (await getChessMemoryStatus(db, collisionOwner, 'Oren')).state;
assert.equal(collisionStatus.gamesSeen, 2);
assert.equal(collisionStatus.gamesAdded, 2, 'verified provider rows remain counted after a lost checkpoint');
assert.equal(collisionStatus.gamesDuplicate, 0);
const collisionRows = db.rows('user_chess_memory_games').filter(row => row.user_id === collisionOwner);
assert.equal(collisionRows.length, 3, 'conflicting local record is retained alongside both authentic provider games');
const providerAliasRows = db.rows('user_chess_memory_aliases').filter(row => row.user_id === collisionOwner && row.source === 'chesscom' && row.source_game_id === 'https://www.chess.com/game/live/184658628628');
assert.equal(providerAliasRows.length, 2, 'conflicting and verified source aliases coexist');
const authenticRow = collisionRows.find(row => row.game_json.pgn === PGN);
assert.ok(providerAliasRows.some(row => row.provider_verified && row.training_eligible && row.identity_key === authenticRow.identity_key));
assert.ok(providerAliasRows.some(row => !row.provider_verified && !row.training_eligible));

// Exact malformed source bytes can be resumed safely; a malformed row does not block later legal games.
const malformedOwner = 'owner-malformed-retry';
const malformedPgn = '[Event "unparsed"]\n[Link "https://www.chess.com/game/live/184658628631"]\n[White "Oren"]\n[Black "Rival"]\n\nnot legal pgn';
const malformedLater = PGN.replace('184658628628', '184658628632');
const malformedImport = (afterCheckpoint) => importNextChessComPage({
  db, userId: malformedOwner, username: 'Oren', fetchImpl: providerFetch([malformedPgn, malformedLater]), now: NOW, pageSize: 2, afterCheckpoint,
});
await assert.rejects(malformedImport(({ phase }) => { if (phase === 'before-checkpoint') throw Error('malformed checkpoint lost'); }), /malformed checkpoint lost/);
assert.equal((await malformedImport()).status, 'complete');
const malformedStatus = (await getChessMemoryStatus(db, malformedOwner, 'Oren')).state;
assert.equal(malformedStatus.gamesSeen, 2);
assert.equal(malformedStatus.gamesAdded, 2);
assert.equal(malformedStatus.gamesDuplicate, 0);
assert.equal(malformedStatus.gamesUnverified, 1);

await checkLocalIdentity(createFakeSupabase(), 'local-identity-owner');
console.log('PASS: saved/DNA ingestion, checkpoint idempotence, bot-training exclusion, linked and unlinked aliases, concurrent imports, per-ply alignment and owner isolation.');
