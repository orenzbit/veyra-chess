import assert from 'node:assert/strict';
import { Chess } from '../rules-src/chess-compat.mjs';
import { buildCoachMessages } from '../netlify/functions/lib/ai-coach-policy.mjs';
import {
  AI_CHESS_ENGINE_VERSION,
  analyzePositionForCoach,
  clearChessEvidenceCacheForTests,
  DEFAULT_CHESS_SEARCH_BUDGET,
  verifySuggestedMove,
} from '../netlify/functions/lib/ai-chess-evidence.mjs';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

const passed = [];
async function test(name, run) {
  await run();
  passed.push(name);
  console.log('PASS:', name);
}

await test('verifies legal and illegal suggested moves without an AI request', () => {
  assert.deepEqual(verifySuggestedMove({ fen: START, suggestedMoveUci: 'e2e4', engineBestMoveUci: 'e2e4' }), {
    legal: true, reason: 'matches_engine_top_choice', engineBestMatch: true,
  });
  assert.deepEqual(verifySuggestedMove({ fen: START, suggestedMoveUci: 'e2e5', engineBestMoveUci: 'e2e4' }), {
    legal: false, reason: 'illegal_move', engineBestMatch: false,
  });
  assert.deepEqual(verifySuggestedMove({ fen: START, suggestedMoveUci: 'not-a-move' }), {
    legal: false, reason: 'invalid_move_format', engineBestMatch: false,
  });
});

await test('does not claim that every legal move is the engine best move', () => {
  const result = verifySuggestedMove({ fen: START, suggestedMoveUci: 'd2d4', engineBestMoveUci: 'e2e4' });
  assert.equal(result.legal, true);
  assert.equal(result.engineBestMatch, false);
  assert.equal(result.reason, 'legal_move_requires_quality_context');
});

await test('rejects invalid FEN before calling the engine', async () => {
  let called = false;
  await assert.rejects(
    () => analyzePositionForCoach({ fen: 'not a FEN', engine: { search: () => { called = true; return {}; } } }),
    /AI_CHESS_FEN_INVALID/,
  );
  assert.equal(called, false);
});

await test('uses bounded engine search and returns evidence with score perspective', async () => {
  clearChessEvidenceCacheForTests();
  const calls = [];
  const engine = {
    search(fen, budget) {
      calls.push({ fen, budget });
      return { uci: 'e2e4', score: 23, depth: 8, nodes: 45_000 };
    },
  };
  const result = await analyzePositionForCoach({ fen: START, engine });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].budget, DEFAULT_CHESS_SEARCH_BUDGET);
  assert.equal(result.bestMoveUci, 'e2e4');
  assert.equal(result.evaluationCp, 23);
  assert.equal(result.evaluationPerspective, 'white');
  assert.equal(result.engineVersion, AI_CHESS_ENGINE_VERSION);
  assert.equal(result.source, 'veyra-chess-engine');
  assert.equal(result.cacheHit, false);
});

await test('reuses cached deterministic analysis for repeated positions', async () => {
  clearChessEvidenceCacheForTests();
  let calls = 0;
  const engine = { search: () => { calls += 1; return { uci: 'e2e4', score: 12, depth: 6, nodes: 9000 }; } };
  const first = await analyzePositionForCoach({ fen: START, engine });
  const second = await analyzePositionForCoach({ fen: START, engine });
  assert.equal(calls, 1);
  assert.equal(first.cacheHit, false);
  assert.equal(second.cacheHit, true);
});

await test('rejects unbounded engine budgets and invalid engine results', async () => {
  await assert.rejects(() => analyzePositionForCoach({
    fen: START, budget: { maxDepth: 99 }, engine: { search: () => ({ uci: 'e2e4' }) },
  }), /AI_CHESS_DEPTH_LIMIT_INVALID/);
  await assert.rejects(() => analyzePositionForCoach({
    fen: START, budget: null, engine: { search: () => ({ uci: 'e2e4' }) },
  }), /AI_CHESS_BUDGET_INVALID/);
  clearChessEvidenceCacheForTests();
  await assert.rejects(() => analyzePositionForCoach({
    fen: START, engine: { search: () => ({ uci: 'e2e5', score: 0 }) },
  }), /AI_CHESS_ENGINE_ILLEGAL_MOVE/);
});

await test('real WASM engine evidence survives the coach prompt boundary', async () => {
  clearChessEvidenceCacheForTests();
  for (const fen of [START, '7k/5Q2/6K1/8/8/8/8/8 w - - 0 1', '8/8/8/8/8/6k1/5q2/7K b - - 0 1']) {
    const result = await analyzePositionForCoach({fen});
    assert.equal(verifySuggestedMove({fen,suggestedMoveUci:result.bestMoveUci}).legal,true);
    assert.ok(Number.isSafeInteger(result.nodes) && result.nodes >= 0, 'real engine must expose its measured node count');
    assert.ok(Number.isInteger(result.depth) && result.depth >= 1, 'real engine must expose depth');
    const messages = buildCoachMessages({question:'Explain the position',chessContext:{fen,engineEvidence:result},shareConsent:true});
    const data = JSON.parse(messages.at(-1).content.split('\n\n').at(-1));
    assert.equal(data.chess_context.engineEvidence?.bestMoveUci,result.bestMoveUci,'actual engine evidence must reach the model');
    assert.equal(data.chess_context.engineEvidence.nodes,result.nodes);
    if (fen !== START) {
      const board=new Chess(fen);
      board.move({from:result.bestMoveUci.slice(0,2),to:result.bestMoveUci.slice(2,4)});
      assert.equal(board.isCheckmate(),true,'independently verify the forced mate in one');
    }
  }
});
assert.equal(passed.length, 7);
console.log('PASS: ' + passed.length + '/7 AI chess evidence suites');
