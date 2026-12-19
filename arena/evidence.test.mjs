import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture.mjs';
import { makePlan } from './plan.mjs';
import { startRecord } from './game.mjs';
import { evaluateStage } from './evidence.mjs';
// Clock adjudication produces scripted outcomes only. Each opening starts White.
function setup() {
  const p = makePlan(fixture());
  const d = {
    engineHash: p.config.engineHash,
    rulesHash: p.config.rulesHash,
    createBoard(fen) {
      let n = 0;
      return {
        fen: () => fen,
        turn: () => (n % 2 ? 'b' : 'w'),
        moves: () => [{ from: 'a1', to: 'a2' }],
        move: () => {
          n++;
          return true;
        },
        isCheckmate: () => false,
        isDraw: () => n === 2,
      };
    },
    flagResult: () => '0-1',
  };
  const records = p.games.map((g) => ({
    ...startRecord(p, g.gameId),
    flagMs: p.config.initialMs,
  }));
  return { p, d, records };
}
test('D: missing vs completed, color swap, degenerate evidence cannot pass', () => {
  const { p, d, records } = setup();
  const a = evaluateStage(p, 12, records.slice(0, 1), d);
  assert.equal(a.verdict, 'incomplete');
  assert.equal(a.completed, 1);
  assert.equal(a.duel.l, 1);
  assert.equal(a.duel.score, 0);
  assert.equal(a.duel.meanCpLoss, null);
  const b = evaluateStage(p, 12, records.slice(0, 12).reverse(), d);
  assert.equal(b.verdict, 'extend');
  assert.equal(b.duel.score, 0.5);
  assert.equal(b.blocks, 2);
  const c = evaluateStage(p, 96, records, d);
  assert.equal(c.verdict, 'inconclusive');
  assert.deepEqual(c.direct, {
    estimate: 0,
    lower: 0,
    upper: 0,
    degenerate: true,
  });
  assert.deepEqual(c.control, c.direct);
  assert.throws(() => evaluateStage(p, 12, [records[0], records[0]], d));
  assert.throws(() => evaluateStage(p, 12, [records[13]], d));
});
test('D: genuine draw and measured zero vs missing', () => {
  const { p, d, records } = setup();
  const r = {
    ...records[0],
    flagMs: null,
    plies: [
      { uci: 'a1a2', spentMs: 0, cpLoss: 0 },
      { uci: 'a1a2', spentMs: 0, cpLoss: null },
    ],
  };
  const a = evaluateStage(p, 12, [r], d);
  assert.equal(a.duel.d, 1);
  assert.equal(a.duel.measuredPlies, 1);
  assert.equal(a.duel.meanCpLoss, 0);
  assert.ok(Object.isFrozen(a.duel));
});
