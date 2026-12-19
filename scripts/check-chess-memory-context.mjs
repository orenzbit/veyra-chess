import assert from 'node:assert/strict';
import { createFakeSupabase } from './lib/fake-supabase.mjs';
import { importNextChessComPage } from '../netlify/functions/lib/chess-memory-import.mjs';
import { importNextLichessPage } from '../netlify/functions/lib/chess-memory-lichess.mjs';
import { ingestSavedGameRecord } from '../netlify/functions/lib/chess-memory-local.mjs';
import { getMemoryHistoryPage, getTrainingMemoryPage } from '../netlify/functions/lib/chess-memory-plies.mjs';

const owner = 'context-test';
const id = 'abcd1234';
const played = 1796994110;
const archive = 'https://api.chess.com/pub/player/player/games/2026/12';
const source = { chesscom: 'https://www.chess.com/game/live/11223344', lichess: 'https://lichess.org/' + id };
function game(provider) {
  const pgn = '[White "Rival"]\n[Black "Player"]\n[Site "' + source[provider] + '"]\n[TimeControl "600"]\n[Result "*"]\n\n1. e4 e5 *';
  return { pgn, confirmed: pgn.replace('[Result', '[WhiteElo "1580"]\n[BlackElo "1510"]\n[Result').replace('e4 e5', 'e4 {[%clk 0:09:58.7]} e5') };
}
async function fromProvider(db, provider) {
  const { confirmed: pgn } = game(provider);
  const options = { userId: owner, username: 'player', db };
  if (provider === 'chesscom') return importNextChessComPage({ ...options, fetchImpl: async input => {
    if (input === 'https://api.chess.com/pub/player/player/games/archives') return Response.json({ archives: [archive] });
    assert.equal(input, archive);
    return Response.json({ games: [{ pgn, url: source[provider], time_class: 'rapid', end_time: played }] });
  } });
  return importNextLichessPage({ ...options, fetchImpl: async () => new Response(JSON.stringify({ id, pgn, createdAt: played * 1000,
    players: { white: { user: { id: 'rival' } }, black: { user: { id: 'player' } } }, variant: 'standard', speed: 'rapid',
    clocks: [59950, 59000] }) + '\n') });
}
const local = (db, provider, bot = false) => ingestSavedGameRecord({ db, userId: owner, row: {
  id: bot ? 'bot-game' : 'upload', pgn: game(provider).pgn, meta: { source: bot ? 'bot' : 'upload' },
} });

for (const provider of ['chesscom', 'lichess']) {
  const results = [];
  for (const savedFirst of [true, false]) {
    const db = createFakeSupabase();
    if (savedFirst) {
      await local(db, provider);
      const stage = (await getMemoryHistoryPage(db, owner)).games[0];
      assert.equal(stage.playerColor, null);
      assert.equal(stage.timeClass, null, 'duration does not identify an official time class');
      assert.equal(stage.verifiedProvider, null);
      assert.equal((await getTrainingMemoryPage(db, owner)).games.length, 0);
      let failed = false;
      const interrupt = async (path, options) => {
        if (!failed && path.startsWith('user_chess_memory_aliases?') && options?.method === 'PATCH') {
          failed = true;
          throw new Error('interrupted_qualification');
        }
        return db(path, options);
      };
      await assert.rejects(fromProvider(interrupt, provider), /interrupted_qualification/);
      assert.equal((await getTrainingMemoryPage(db, owner)).games.length, 0);
    }
    await fromProvider(db, provider);
    if (!savedFirst) await local(db, provider);
    const records = db.rows('user_chess_memory_games');
    assert.equal(records.length, 1);
    assert.equal(records[0].game_json.pgn, savedFirst ? game(provider).pgn : game(provider).confirmed);
    assert.equal(db.rows('user_chess_memory_plies').length, 2);
    const training = (await getTrainingMemoryPage(db, owner)).games[0];
    const history = (await getMemoryHistoryPage(db, owner)).games[0];
    assert.deepEqual(history, training);
    assert.equal(training.playerColor, 'black');
    assert.equal(training.verifiedProvider, provider);
    assert.equal(training.timeClass, 'rapid');
    assert.deepEqual(training.plies.map(move => move.clockSecondsAfter), provider === 'lichess' ? [599.5, 590] : [598.7, null]);
    assert.equal(training.plies[0].clockSource, provider === 'lichess' ? 'provider' : 'pgn');
    assert.equal(training.whiteRating, 1580);
    assert.equal(training.blackRating, 1510);
    assert.equal(training[provider === 'chesscom' ? 'playedAt' : 'sourceCreatedAt'], new Date(played * 1000).toISOString());
    assert.equal(training[provider === 'chesscom' ? 'sourceCreatedAt' : 'playedAt'], null);
    assert.equal(Object.hasOwn(training, 'provider_context'), false);
    assert.equal(Object.hasOwn(training, 'pgn'), false);
    assert.equal((await getTrainingMemoryPage(db, 'other-owner')).games.length, 0);
    const { playerColor, timeClass, timeControl, playedAt, sourceCreatedAt, plies } = training;
    results.push({ playerColor, timeClass, timeControl, playedAt, sourceCreatedAt, plies });
    const conflict = { user_id: owner, identity_key: 'another-page', source: provider, source_game_id: source[provider],
      provider_verified: true, training_eligible: true, provider_context: { playerColor: 'black' } };
    db.seed('user_chess_memory_aliases', [{ ...conflict, user_id: 'other-owner' }, { ...conflict, provider_verified: false }]);
    const exact = { identityKey: training.identityKey };
    assert.equal((await getTrainingMemoryPage(db, owner, exact)).games.length, 1);
    const duplicate = db.rows('user_chess_memory_aliases').find(alias => alias.identity_key === 'another-page' && alias.user_id === owner);
    duplicate.provider_verified = true;
    assert.equal((await getTrainingMemoryPage(db, owner, exact)).games.length, 0, 'second provider grant outside requested page');
    assert.equal((await getMemoryHistoryPage(db, owner, exact)).games[0].verifiedProvider, null);
    duplicate.training_eligible = false;
    assert.equal((await getTrainingMemoryPage(db, owner, exact)).games.length, 1);
    db.seed('user_chess_memory_aliases', [{ user_id: owner, identity_key: training.identityKey, source: provider, source_game_id: 'wrong-side',
      provider_verified: true, training_eligible: true, provider_context: { playerColor: 'white' } }]);
    assert.equal((await getTrainingMemoryPage(db, owner)).games.length, 0, 'disagreement between verified identities blocks training');
  }
  assert.deepEqual(results[0], results[1], 'source order must not determine training facts');
  const practice = createFakeSupabase();
  await local(practice, provider, true);
  await fromProvider(practice, provider);
  const alias = practice.rows('user_chess_memory_aliases').find(row => row.source === provider);
  assert.equal(alias.provider_verified, true, 'the provider may confirm a game without allowing it to train');
  assert.equal(alias.training_eligible, false);
  assert.equal(alias.training_exclusion_reason, 'bot_practice');
  assert.equal((await getTrainingMemoryPage(practice, owner)).games.length, 0);
  assert.equal((await getMemoryHistoryPage(practice, owner)).games[0].botPractice, true);
}
console.log('PASS: saved-first and provider-first color, class, ratings, timestamps, alias retry, owner isolation and conflict exclusions.');
