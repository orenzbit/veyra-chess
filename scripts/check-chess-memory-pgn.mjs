import assert from 'node:assert/strict';
import { canonicalizeGame } from '../netlify/functions/lib/chess-memory-import.mjs';
import { sameRecordedGame, validateMemoryPgn } from '../netlify/functions/lib/chess-memory-pgn.mjs';
import { extractPlyFacts } from '../netlify/functions/lib/chess-memory-plies.mjs';
import { ingestSavedGameRecord } from '../netlify/functions/lib/chess-memory-local.mjs';
import { createFakeSupabase } from './lib/fake-supabase.mjs';

const standard = '[White "A"]\n[Black "B"]\n[Result "*"]\n\n1. e4 e5 *';
const commentsAndVariations = '[White "A"]\n[Black "B"]\n[Result "*"]\n\n1.e4{note} (1. d4 (1. Nf3) d5) {fake 0-1} 1...e5$1 2.Nf3 Nc6 *';
const customFen = '[SetUp "1"]\n[FEN "4k3/P7/8/8/8/8/8/4K3 w - - 0 1"]\n[Result "*"]\n\n1. a8=Q+ Kf7 *';
const leadingBlankCustomFen = `\n${customFen}`;
const missingFen = '[SetUp "1"]\n[Result "*"]\n\n1. e4 e5 *';
const movesAfterResult = '[Result "1-0"]\n\n1. e4 1-0 e5';
const mismatchedResult = '[Result "0-1"]\n\n1. e4 1-0';
const malformedVariation = '[Result "*"]\n\n1. e4 (1. d4 d5 *';
const malformedComment = '[Result "*"]\n\n1. e4 {unfinished e5 *';
const phantomEnPassant = '[SetUp "1"]\n[FEN "4k3/8/8/4P3/8/8/8/4K3 w - d6 0 2"]\n[Result "*"]\n\n2. exd6 *';
const legalEnPassant = '[SetUp "1"]\n[FEN "4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2"]\n[Result "*"]\n\n2. exd6 *';

assert.equal(validateMemoryPgn(standard).legal, true);
assert.equal(validateMemoryPgn(commentsAndVariations).legal, true, 'inline comments, NAGs, and nested variations do not alter mainline parsing');
assert.equal(extractPlyFacts(commentsAndVariations).length, 4, 'only mainline moves become training facts');
assert.equal(validateMemoryPgn(leadingBlankCustomFen).legal, true, 'leading blank before custom-FEN headers is tolerated for parsing');
assert.equal(extractPlyFacts(leadingBlankCustomFen)[0].played_uci, 'a7a8q');
assert.equal(validateMemoryPgn(missingFen).legal, false, 'SetUp=1 without FEN is invalid');
assert.equal(validateMemoryPgn(movesAfterResult).legal, false, 'mainline moves after a result marker are invalid');
assert.equal(validateMemoryPgn(mismatchedResult).legal, false, 'header and movetext results must agree');
assert.equal(validateMemoryPgn(malformedVariation).legal, false, 'unclosed variation is rejected');
assert.equal(validateMemoryPgn(malformedComment).legal, false, 'unclosed comment is rejected');
assert.equal(validateMemoryPgn(phantomEnPassant).legal, false, 'FEN en-passant target requires the just-moved pawn');
assert.equal(validateMemoryPgn(legalEnPassant).legal, true, 'legal en-passant position remains supported');
assert.equal(extractPlyFacts(legalEnPassant)[0].played_uci, 'e5d6');

const castles = '[SetUp "1"]\n[FEN "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1"]\n\n1. O-O O-O-O *';
assert.deepEqual(extractPlyFacts(castles).map(fact => fact.played_uci), ['e1g1', 'e8c8']);
for (const invalid of [
  castles.replace('R3K2R', 'R3K3'), castles.replace('R3K2R', 'R3K2r'),
  castles.replace('r3k2r', '4k2r'), castles.replace('r3k2r', 'r2k3r'),
  legalEnPassant.replace('d6 0 2', 'd6 1 2'),
]) {
  assert.equal(validateMemoryPgn(invalid).legal, false, 'impossible castling or pawn history');
  assert.equal(validateMemoryPgn(invalid, { replay: false }).structuralValid, false, 'reject invalid starts on legacy reads too');
  assert.equal(extractPlyFacts(invalid), null);
}

const startWithNoAdjacentPawn = '[SetUp "1"]\n[FEN "4k3/8/8/3p4/8/8/8/4K2R w - d6 0 2"]\n\n2. Rh2 *';
assert.equal(validateMemoryPgn(startWithNoAdjacentPawn).legal, true, 'a real two-step pawn move need not allow capture');
for (const invalid of [
  startWithNoAdjacentPawn.replace('3p4', '8'),
  startWithNoAdjacentPawn.replace('d6 0 2', 'd6 5 2'),
  '[SetUp "0"]\n' + customFen,
  '[White "Wrong"]\n' + standard,
]) {
  assert.equal(validateMemoryPgn(invalid).legal, false, 'no phantom target or duplicate identity/position headers');
  assert.equal(validateMemoryPgn(invalid, { replay: false }).structuralValid, false);
}
assert.equal(canonicalizeGame({ pgn: '[UTCDate "2026.02.29"]\n' + standard }).gameJson.date, null);
assert.equal(canonicalizeGame({ pgn: '[UTCDate "2024.02.29"]\n' + standard }).gameJson.date, '2024-02-29');
assert.equal(canonicalizeGame({ pgn: standard, endTime: Number.MAX_VALUE }).gameJson.playedAt, null);
const canonical = canonicalizeGame({ provider: 'saved', sourceGameId: 'fixture', pgn: leadingBlankCustomFen, userColor: 'w' });
assert.equal(canonical.legal, true);
assert.equal(canonical.gameJson.pgn, leadingBlankCustomFen, 'the original PGN string is preserved byte-for-byte in the source record');
assert.equal(canonical.gameJson.plyCount, 2);
assert.equal(sameRecordedGame(leadingBlankCustomFen, customFen), true, 'parser normalization does not duplicate equivalent source games');
assert.equal(sameRecordedGame(missingFen, standard), false, 'invalid PGNs never compare equal to legal games');
assert.equal(sameRecordedGame(missingFen, missingFen), true, 'exact malformed source retries still converge idempotently');

const owner = 'memory-pgn-normal-entry';
const db = createFakeSupabase();
const savedRaw = `\n${missingFen}`;
const ingest = await ingestSavedGameRecord({ db, userId: owner, row: { id: 'invalid-source', pgn: savedRaw, meta: { source: 'upload' } } });
const stored = db.rows('user_chess_memory_games').find(row => row.user_id === owner);
assert.equal(ingest.unverified, true, 'normal saved-game ingestion marks malformed PGN unverified');
assert.equal(stored.game_json.pgn, savedRaw, 'normal ingestion preserves malformed source bytes for repair');
assert.equal(stored.game_json.legalPgn, false);
assert.equal(db.rows('user_chess_memory_plies').filter(row => row.user_id === owner).length, 0);

console.log('PASS: strict memory PGN structure, comments/variations, custom FEN, result ordering, and en-passant validation.');
