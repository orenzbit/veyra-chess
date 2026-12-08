import assert from 'node:assert/strict';
import { createFakeSupabase } from './lib/fake-supabase.mjs';
import { backfillPlyPage, extractPlyFacts, getMemoryHistoryPage, getTrainingMemoryPage } from '../netlify/functions/lib/chess-memory-plies.mjs';

const standard = `[Event "Ply facts"]\n[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e5 *`;
const blackToMove = `[Event "Black to move"]\n[SetUp "1"]\n[FEN "4k3/8/8/8/8/8/8/4K3 b - - 0 1"]\n[White "A"]\n[Black "B"]\n[Result "*"]\n\n1... Ke7 *`;
assert.deepEqual(extractPlyFacts(standard).map(row => [row.fen_before.split(' ')[1], row.played_uci, row.mover_color]), [
  ['w', 'e2e4', 'w'], ['b', 'e7e5', 'b'],
]);
assert.deepEqual(extractPlyFacts(blackToMove).map(row => [row.fen_before.split(' ')[1], row.played_uci, row.mover_color]), [['b', 'e8e7', 'b']]);
assert.equal(extractPlyFacts(standard.replace('[Result "*"]', '[Variant "Chess960"]')), null, 'variant PGNs never get standard-chess move facts');
assert.equal(extractPlyFacts('not a legal PGN'), null);

const owner = 'ply-owner';
const db = createFakeSupabase();
db.seed('user_chess_memory_games', [
  { user_id: owner, identity_key: 'legacy-valid', provider: 'saved', fingerprint: 'a'.repeat(64), game_json: { pgn: standard } },
  { user_id: owner, identity_key: 'legacy-variant', provider: 'lichess', fingerprint: 'b'.repeat(64), game_json: { pgn: standard.replace('[Result "*"]', '[Variant "Chess960"]'), variant: 'Chess960', legalPgn: true } },
]);
const firstBackfill = await backfillPlyPage({ db, userId: owner, pageSize: 2, now: new Date('2026-12-08T10:00:00Z') });
assert.equal(firstBackfill.status, 'more');
const result = await backfillPlyPage({ db, userId: owner, pageSize: 2, now: new Date('2026-12-08T10:02:00Z') });
assert.equal(result.status, 'complete');
assert.equal(db.rows('user_chess_memory_plies').filter(row => row.user_id === owner && row.identity_key === 'legacy-valid').length, 2);
assert.equal(db.rows('user_chess_memory_plies').filter(row => row.user_id === owner && row.identity_key === 'legacy-variant').length, 0);
const legacy = db.rows('user_chess_memory_games').find(row => row.identity_key === 'legacy-valid');
assert.equal(legacy.game_json.legalPgn, true, 'valid legacy PGNs are marked legal after successful backfill');
assert.equal(legacy.game_json.plyFactsStatus, 'ready');
const variant = db.rows('user_chess_memory_games').find(row => row.identity_key === 'legacy-variant');
assert.equal(variant.game_json.legalPgn, true, 'unsupported variant does not get mislabeled as malformed PGN');
assert.equal(variant.game_json.plyFactsStatus, 'unsupported_variant');

// Simulate PostgREST's default max-rows=1000 and verify both read projections page
// the joined per-ply rows instead of returning a silently truncated game.
const many = createFakeSupabase();
many.seed('user_chess_memory_games', [{ user_id: owner, identity_key: 'many', provider: 'saved', fingerprint: 'c'.repeat(64), game_json: { pgn: standard, plyCount: 1080, legalPgn: true } }]);
many.seed('user_chess_memory_aliases', [{ user_id: owner, identity_key: 'many', source: 'lichess', source_game_id: 'https://lichess.org/abcdefgh', provider_verified: true, training_eligible: true }]);
many.seed('user_chess_memory_plies', Array.from({ length: 1080 }, (_, ply_index) => ({ user_id: owner, identity_key: 'many', ply_index, fen_before: 'fen-' + ply_index, played_uci: 'e2e4', mover_color: ply_index % 2 ? 'b' : 'w' })));
assert.equal((await getMemoryHistoryPage(many, owner)).games[0].plies.length, 1080);
const training = await getTrainingMemoryPage(many, owner);
assert.equal(training.games[0].plies.length, 1080);
assert.equal(training.games[0].trainingEligible, true);
assert.equal((await getMemoryHistoryPage(many, 'different-owner')).games.length, 0);
console.log('PASS: exact standard/black-to-move facts, variant exclusion, legacy backfill status, owner isolation, and >1000-row history/training reads.');
