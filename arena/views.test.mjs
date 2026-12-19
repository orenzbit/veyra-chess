import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture.mjs';
import { makePlan } from './plan.mjs';
import { makeState, apply } from './ledger.mjs';
import { ownerSummary, replayAt, publicProgress } from './views.mjs';
test('F: public exact allowlist, rewind, detached outputs, tampered input', () => {
  const p = makePlan(fixture()),
    s = makeState(p);
  const d = {
    engineHash: p.config.engineHash,
    rulesHash: p.config.rulesHash,
    createBoard(fen) {
      let n = 0;
      return {
        fen: () => fen,
        turn: () => (n ? 'b' : 'w'),
        moves: () => [{ from: 'a1', to: 'a2' }],
        move: () => {
          n++;
          return true;
        },
        isCheckmate: () => n === 1,
        isDraw: () => false,
      };
    },
  };
  assert.deepEqual(publicProgress(p, s, d), {
    stage: 12,
    phase: 'running',
    completed: 0,
    scheduled: 12,
    percent: 0,
  });
  const a = apply(
    p,
    s,
    { kind: 'claim', expectedRevision: 0, now: 0, worker: 'w', ttlMs: 100 },
    d,
  );
  const record = {
    ...a.claim.record,
    plies: [{ uci: 'a1a2', spentMs: 0, cpLoss: null }],
  };
  const b = apply(
    p,
    a.state,
    {
      kind: 'save',
      expectedRevision: 1,
      now: 1,
      worker: 'w',
      gameId: record.gameId,
      epoch: 1,
      record,
      interrupted: false,
    },
    d,
  ).state;
  const pub = publicProgress(p, b, d);
  assert.deepEqual(pub, {
    stage: 12,
    phase: 'running',
    completed: 1,
    scheduled: 12,
    percent: 8,
  });
  assert.ok(!JSON.stringify(pub).includes(p.planId));
  assert.equal(replayAt(p, b, record.gameId, 0, d).result, null);
  assert.equal(replayAt(p, b, record.gameId, 1, d).result, '1-0');
  assert.equal(replayAt(p, b, p.games[1].gameId, 0, d).lastUci, null);
  assert.throws(() => replayAt(p, b, p.games[13].gameId, 0, d));
  const o = ownerSummary(p, b, d);
  o.games[0].result = 'bad';
  assert.equal(ownerSummary(p, b, d).games[0].result, '1-0');
  const t = structuredClone(b);
  t.rows[0].record.plies[0].uci = 'h1h2';
  assert.throws(() => publicProgress(p, t, d));
});
