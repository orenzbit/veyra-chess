import assert from 'node:assert/strict';
import { createFakeSupabase } from './lib/fake-supabase.mjs';
import { canonicalizeGame, importNextChessComPage } from '../netlify/functions/lib/chess-memory-import.mjs';
import { backfillPlyPage, getMemoryHistoryPage, getTrainingMemoryPage, projectImportedPlies } from '../netlify/functions/lib/chess-memory-plies.mjs';

const owner = 'repair-owner';
const other = 'other-owner';
const pgn = '\n[White "player"]\n[Black "opponent"]\n[SetUp "1"]\n[FEN "4k3/P7/8/8/8/8/8/4K3 w - - 0 1"]\n[Result "*"]\n\n1. a8=Q+ Kf7 *';
const url = 'https://www.chess.com/game/live/12345678';
const archive = 'https://api.chess.com/pub/player/player/games/2026/12';
const item = canonicalizeGame({ pgn, provider: 'chesscom', sourceGameId: url, userColor: 'w' });
const key = item.identityKey;
const legacy = { pgn, legalPgn: false, plyCount: null, plyFactsStatus: 'invalid', retained: 'original' };

function fixture() {
  const db = createFakeSupabase();
  db.seed('user_chess_memory_games', [owner, other].map(user_id => ({
    user_id, identity_key: key, provider: 'chesscom', source_game_id: url, game_json: structuredClone(legacy),
  })));
  db.seed('user_chess_memory_aliases', [{ user_id: owner, identity_key: key, source: 'chesscom', source_game_id: url,
    provider_verified: true, training_eligible: false, training_exclusion_reason: 'illegal_pgn' }]);
  db.seed('user_chess_memory_ply_backfill', [{ user_id: owner, completed: true, revision: 1, cursor: { afterIdentityKey: key }, games_seen: 1, games_unverified: 1 }]);
  return db;
}
const reimport = db => importNextChessComPage({ db, userId: owner, username: 'player', fetchImpl: async input => {
  if (input === 'https://api.chess.com/pub/player/player/games/archives') return Response.json({ archives: [archive] });
  if (input === archive) return Response.json({ games: [{ pgn, url, time_class: 'rapid', end_time: 1796994110 }] });
  throw Error('unexpected_provider_call');
} });

for (const failure of ['missing', 'different', 'lost_ack', 'source_edit', 'bot_practice']) {
  const db = fixture();
  const current = () => db.rows('user_chess_memory_games').find(row => row.user_id === owner).game_json;
  let injected = false;
  const interrupted = async (path, options) => {
    assert.ok(!decodeURIComponent(path).includes(pgn), 'raw PGNs never enter a request URL');
    if (path.startsWith('user_chess_memory_plies?select=') && ['missing', 'different'].includes(failure)) {
      injected = true;
      const rows = await db(path, options);
      if (failure === 'missing') return rows.slice(1);
      rows[0].played_uci = 'a7a8r';
      return rows;
    }
    if (path === 'rpc/repair_user_chess_memory_validation') {
      injected = true;
      if (failure === 'source_edit') current().retained = 'newer';
      if (failure === 'bot_practice') db.seed('user_chess_memory_aliases', [{
        user_id: owner, identity_key: key, source: 'saved', source_game_id: 'bot-session',
        training_exclusion_reason: 'bot_practice', provider_verified: false, training_eligible: false,
      }]);
      const updated = await db(path, options);
      if (failure === 'lost_ack') throw new Error('lost_ack');
      return updated;
    }
    return db(path, options);
  };
  if (failure === 'bot_practice') await reimport(interrupted);
  else {
    await assert.rejects(reimport(interrupted), {
      message: { missing: 'memory_plies_not_confirmed', different: 'memory_plies_mismatch',
        lost_ack: 'lost_ack', source_edit: 'memory_validation_conflict' }[failure],
    });
    assert.equal(db.rows('user_chess_memory_imports')[0].completed, false);
    if (failure !== 'lost_ack') assert.equal(current().legalPgn, false);
    assert.equal((await getTrainingMemoryPage(db, owner)).games.length, 0, 'a failed read-back cannot issue a training grant');
    assert.equal((await reimport(db)).status, 'complete');
  }
  assert.ok(injected);
  assert.equal((await backfillPlyPage({ db, userId: owner })).gamesProcessed, 0, 'finished scans remain finished');
  assert.equal(db.rows('user_chess_memory_games').length, 2, 'one row per owner');
  assert.deepEqual(db.rows('user_chess_memory_games').find(row => row.user_id === other).game_json, legacy);
  assert.equal(current().pgn, pgn);
  assert.equal(current().retained, failure === 'source_edit' ? 'newer' : 'original');
  assert.equal(current().plyFactsStatus, 'ready');
  assert.equal(current().memoryPgnValidation.legal, true);
  assert.equal(db.rows('user_chess_memory_plies').length, 2);
  const history = (await getMemoryHistoryPage(db, owner, { identityKey: key })).games[0];
  assert.deepEqual(history.plies.map(ply => ply.uci), ['a7a8q', 'e8f7']);
  assert.equal(history.pliesReady, true);
  assert.equal(history.botPractice, failure === 'bot_practice');
  assert.equal((await getTrainingMemoryPage(db, owner)).games.length, failure === 'bot_practice' ? 0 : 1);
}

const concurrent = fixture();
await Promise.all([1, 2].map(() => projectImportedPlies(concurrent, owner, key, item, structuredClone(legacy))));
assert.equal(concurrent.rows('user_chess_memory_plies').length, 2, 'same concurrent repair converges');
const mismatch = fixture();
await assert.rejects(projectImportedPlies(mismatch, owner, key, item, { ...legacy, pgn: '1. e4 e5 *' }), /memory_source_mismatch/);
assert.equal(mismatch.rows('user_chess_memory_plies').length, 0);
console.log('PASS: verified reimport after completed backfill, stale-write protection, lost acknowledgement, owner isolation and bot veto.');
