import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { ANALYSIS_SCHEMA_VERSION, ENGINE_VERSION } from '../../netlify/functions/chess-dna.mjs';
import { canonicalizeGame } from '../../netlify/functions/lib/chess-memory-import.mjs';
import { ingestLocalHistoryPage, ingestSavedGameRecord } from '../../netlify/functions/lib/chess-memory-local.mjs';
import { getMemoryHistoryPage, getTrainingMemoryPage } from '../../netlify/functions/lib/chess-memory-plies.mjs';

// Disposable owner only. Use distinct rounds of the same moves on the same day
// so a match on just player names, date and moves would fail this test.
export async function checkLocalIdentity(db, userId) {
  const list = table => db(table + '?select=*&user_id=eq.' + encodeURIComponent(userId));
  const insert = (table, body) => db(table, { method: 'POST', headers: { Prefer: 'return=minimal' },
    body: JSON.stringify(body) });
  const games = 'user_chess_memory_games';
  const dna = 'user_chess_dna_games';
  const aliases = 'user_chess_memory_aliases';
  for (const table of [games, dna, aliases, 'user_chess_memory_ingest_state']) {
    assert.equal((await list(table)).length, 0, 'fresh test owner required');
  }
  const pgn = i => ['[Event "Local fixture"]', '[Date "2026.10.01"]', '[Round "' + i + '"]',
    '[White "Player"]', '[Black "Rival"]', '[Result "*"]', '', '1. e4 e5 2. Nf3 Nc6 *'].join('\n');
  const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6'].map((playedUci, index) => ({
    index, playedUci, classification: 'good',
  }));
  const rounds = [1, 2, 3];
  await insert(dna, rounds.map(i => ({
    user_id: userId, fingerprint: String(i).repeat(64), engine_version: ENGINE_VERSION,
    analysis_schema_version: ANALYSIS_SCHEMA_VERSION,
    game_json: { pgn: pgn(i), playerColor: 'white', analysis: { moves } },
  })));
  const save = (i, adapter = db, source = 'upload') => ingestSavedGameRecord({
    db: adapter, userId, row: { id: randomUUID(), pgn: pgn(i).replace(/\n/g, '\r\n') + '\r\n', meta: { source } },
  });
  const analyze = (adapter = db, afterCheckpoint) =>
    ingestLocalHistoryPage({ db: adapter, userId, source: 'dna', afterCheckpoint });
  const saved = await save(1);
  await assert.rejects(analyze(db, ({ phase }) => {
    if (phase === 'before-checkpoint') throw new Error('fixture interrupted');
  }), /fixture interrupted/);
  const retry = await analyze();
  assert.equal((await list(games)).length, 1, 'a saved PGN and its DNA copy share one game without a URL');
  assert.equal(retry.duplicates, 1);
  assert.equal((await analyze()).added, 1);
  assert.equal((await save(2)).duplicate, true, 'DNA first is also idempotent');

  // Force both imports past the lookup before either gets to insert.
  let release;
  const ready = new Promise(resolve => { release = resolve; });
  let attempts = 0;
  async function simultaneous(path, options) {
    if (path.startsWith(games + '?') && options?.method === 'POST') {
      if (++attempts === 2) release();
      await ready;
    }
    return db(path, options);
  }
  const timeout = setTimeout(release, 3000);
  let pair;
  try { pair = await Promise.all([save(3, simultaneous), analyze(simultaneous)]); }
  finally { clearTimeout(timeout); }
  assert.equal(attempts, 2);
  assert.equal(pair.reduce((sum, item) => sum + Number(item.added), 0), 1);
  const rows = await list(games);
  assert.equal(rows.length, 3, 'distinct rounds survive even with identical moves and dates');
  assert.equal((await list(aliases)).length, 6);
  assert.equal((await list('user_chess_memory_plies')).length, 12);
  assert.equal((await list('user_chess_memory_decisions')).length, 12);
  assert.equal((await save(1, db, 'bot')).identityKey, saved.identityKey);
  assert.equal((await list(aliases)).length, 7);
  for (const row of rows) {
    const { games: [game] } = await getMemoryHistoryPage(db, userId, { identityKey: row.identity_key });
    assert.equal(game.pliesReady, true);
    assert.equal(game.botPractice, row.identity_key === saved.identityKey);
    assert.equal(game.trainingEligible, false);
    assert.deepEqual(game.plies.map(p => p.uci), moves.map(m => m.playedUci));
    assert.ok(game.plies.every(p => p.engineObservations.length === 1));
  }
  assert.equal((await getTrainingMemoryPage(db, userId)).games.length, 0);
  assert.equal((await analyze()).status, 'complete');

  // A previous version used the local source ID as the primary key. The
  // exact text can be beyond the first five candidates for one fingerprint.
  const legacy = Array.from({ length: 6 }, (_, i) => {
    const sourceGameId = (i + 4).toString().repeat(64);
    const item = canonicalizeGame({ provider: 'dna', sourceGameId, pgn: pgn(i + 4) });
    return { user_id: userId, identity_key: item.identityKey, provider: 'dna', source_game_id: sourceGameId,
      fingerprint: item.fingerprint, game_json: item.gameJson };
  });
  assert.equal(new Set(legacy.map(row => row.fingerprint)).size, 1);
  const last = legacy.slice().sort((a, b) => a.identity_key.localeCompare(b.identity_key)).at(-1);
  await insert(games, legacy);
  const reused = await save(Number(last.source_game_id[0]));
  assert.equal(reused.identityKey, last.identity_key);
  assert.equal(reused.added, false);
  assert.equal((await list(games)).length, 9);
  const legacyHistory = await getMemoryHistoryPage(db, userId, { identityKey: last.identity_key });
  assert.equal(legacyHistory.games[0].pliesReady, true);
  assert.equal(legacyHistory.games[0].plies.length, 4);
}
