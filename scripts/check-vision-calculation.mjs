import assert from 'node:assert/strict';
import { Chess } from '../public/vendor/veyra-rules/chess-compat.js';
import { extraIdeas, ideaConceptNames } from '../dist/src/vision-ideas.js';
import { evaluateCalculation } from '../dist/src/vision-calculation.js';
import { createEngine } from './review-benchmark.mjs';

assert.ok(extraIdeas.length >= 12, 'the supplemental deck should be substantially larger than the current four cards');
for (const concept of [4, 5, 6, 7, 8, 9, 2, 10]) assert.ok(extraIdeas.some(card => card.concept === concept), `missing concept ${concept}`);
assert.equal(ideaConceptNames.length, 11);
let legalPlies = 0;
for (const [i, card] of extraIdeas.entries()) {
  const game = new Chess(card.fen);
  assert.equal(card.cue.length, 2); assert.equal(card.why.length, 2);
  for (const [ply, move] of card.line.entries()) {
    const legal = game.moves({ verbose: true }).map(m => m.from + m.to + (m.promotion || ''));
    assert.ok(legal.includes(move), `idea ${i} ply ${ply + 1} illegal: ${move}`);
    game.move({ from: move.slice(0, 2), to: move.slice(2, 4), ...(move[4] ? { promotion: move[4] } : {}) });
    legalPlies++;
  }
}

// A deterministic worker double covers alternative acceptance, first-mistake reporting, and invalid input.
class ReplyWorker {
  constructor(reply) { this.reply = reply || { type: 'result', complete: true, rows: [
    { complete: true, played: 'e2e4', best: 'd2d4', lossCp: 35 },
    { complete: true, played: 'e7e5', best: 'e7e6', lossCp: 210 },
    { complete: true, played: 'd2d4', best: 'e2e4', lossCp: 50 },
  ] }; }
  terminate() { this.terminated = true; }
  postMessage() { queueMicrotask(() => this.onmessage({ data: this.reply })); }
}
const stub = await evaluateCalculation(Chess, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [['e2e4', 'e7e5'], ['d2d4']], { workerFactory: () => new ReplyWorker() });
assert.equal(stub.status, 'evaluated'); assert.equal(stub.firstMistake?.ply, 2); assert.equal(stub.firstMistake?.best, 'e7e6'); assert.deepEqual(stub.acceptedBranches, [1]);
const incomplete = await evaluateCalculation(Chess, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [['e2e4']], { workerFactory: () => new ReplyWorker({ type: 'result', complete: false, rows: [] }) });
assert.equal(incomplete.status, 'inconclusive');
const illegal = await evaluateCalculation(Chess, 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [['e2e5']], { workerFactory: () => { throw new Error('must not start'); } });
assert.equal(illegal.status, 'invalid');

// Real local Chessy WASM engine, through the repository's worker harness. No network calls.
const engine = await createEngine(process.cwd());
const actual = await engine({ id: 'vision-check-white', type: 'variations', fen: extraIdeas[0].fen,
  alternatives: new Chess(extraIdeas[0].fen).moves({ verbose: true }).map(m => m.from + m.to + (m.promotion || '')) });
assert.ok(Array.isArray(actual) && actual.length > 0, 'real engine returned no White-to-move lines');
assert.ok(actual.every(line => Array.isArray(line.pv) && line.pv.length && Number.isFinite(line.score) && line.depth > 0));
const blackFen = '4k3/8/8/8/8/8/8/4K2R b - - 0 1';
const black = await engine({ id: 'vision-check-black', type: 'variations', fen: blackFen,
  alternatives: new Chess(blackFen).moves({ verbose: true }).map(m => m.from + m.to + (m.promotion || '')) });
assert.ok(Array.isArray(black) && black.length > 0, 'real engine returned no Black-to-move lines');
assert.ok(black.every(line => Array.isArray(line.pv) && line.pv.length && Number.isFinite(line.score) && line.depth > 0));
console.log(`Vision calculation checks passed: ${extraIdeas.length} cards, ${legalPlies} legal plies, 3 evaluator cases, ${actual.length + black.length} real WASM lines (both sides).`);
