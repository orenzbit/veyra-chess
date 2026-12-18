import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture.mjs';
import { makePlan } from './plan.mjs';
import { makeState, assertState, apply } from './ledger.mjs';
function setup() {
  const p = makePlan(fixture());
  const cmd = (s, kind, extra = {}, now = 0, worker = 'w') =>
    apply(
      p,
      s,
      { kind, expectedRevision: s.revision, now, worker, ...extra },
      null,
    );
  return { p, cmd, s: makeState(p) };
}
test('C: revision CAS, expiry boundary, fencing, backoff and JSON crash', () => {
  const { p, cmd, s } = setup();
  const a = cmd(s, 'claim', { ttlMs: 10 });
  assert.equal(a.outcome, 'claimed');
  assert.equal(a.claim.epoch, 1);
  assert.equal(
    apply(
      p,
      a.state,
      { kind: 'claim', expectedRevision: 0, now: 0, worker: 'x', ttlMs: 10 },
      null,
    ).outcome,
    'stale',
  );
  const restored = JSON.parse(JSON.stringify(a.state));
  assert.equal(assertState(p, restored), true);
  const f = { gameId: a.claim.gameId, epoch: 1, fatal: false };
  assert.equal(cmd(restored, 'fail', f, 0, 'x').outcome, 'stale');
  assert.equal(cmd(restored, 'fail', f, 10).outcome, 'stale');
  const e = cmd(restored, 'claim', { ttlMs: 10 }, 10);
  assert.equal(e.outcome, 'deferred');
  assert.equal(e.state.rows[0].notBefore, 1010);
  const b = cmd(e.state, 'claim', { ttlMs: 10 }, 1010);
  assert.equal(b.claim.epoch, 2);
  assert.equal(cmd(b.state, 'fail', f, 1011).outcome, 'stale');
  assert.equal(s.revision, 0);
});
test('C: failure exhaustion and overflow', () => {
  const { cmd, s } = setup();
  let a = s;
  for (let i = 0; i < 3; i++) {
    const n = i * 10000;
    const b = cmd(a, 'claim', { ttlMs: 10 }, n);
    a = cmd(
      b.state,
      'fail',
      { gameId: b.claim.gameId, epoch: b.claim.epoch, fatal: false },
      n,
    ).state;
  }
  assert.equal(a.phase, 'stopped');
  assert.equal(a.rows[0].failures, 3);
  assert.equal(cmd(a, 'claim', { ttlMs: 10 }).outcome, 'stopped');
  assert.throws(() => cmd(s, 'claim', { ttlMs: 10 }, Number.MAX_SAFE_INTEGER));
});
test('C: reject altered record shape, poison and state history', () => {
  const { p, s } = setup();
  const a = structuredClone(s);
  a.rows[0].record.gameId = a.rows[1].gameId;
  assert.throws(() => assertState(p, a));
  assert.throws(() => assertState(p, { ...s, extra: true }));
  assert.throws(() => assertState(p, { ...s, phase: 'finished' }));
});
test('C: interrupted prefix survives and cannot be rewritten, including quality', () => {
  const { p, s } = setup();
  const d = {
    rulesHash: p.config.rulesHash,
    engineHash: p.config.engineHash,
    createBoard(fen) {
      let n = 0;
      return {
        fen: () => fen,
        turn: () => (n % 2 ? 'b' : 'w'),
        moves: () => [
          { from: 'a1', to: 'a2' },
          { from: 'b1', to: 'b2' },
        ],
        move: () => {
          n++;
          return true;
        },
        isCheckmate: () => n === 3,
        isDraw: () => false,
      };
    },
  };
  const a = apply(
    p,
    s,
    { kind: 'claim', expectedRevision: 0, now: 0, worker: 'a', ttlMs: 100 },
    d,
  );
  const r = {
    ...a.claim.record,
    plies: [{ uci: 'a1a2', spentMs: 1, cpLoss: 0 }],
  };
  const b = apply(
    p,
    a.state,
    {
      kind: 'save',
      expectedRevision: 1,
      now: 1,
      worker: 'a',
      gameId: r.gameId,
      epoch: 1,
      record: r,
      interrupted: true,
    },
    d,
  );
  assert.equal(b.outcome, 'deferred');
  assert.equal(b.state.rows[0].record.plies.length, 1);
  const c = apply(
    p,
    JSON.parse(JSON.stringify(b.state)),
    { kind: 'claim', expectedRevision: 2, now: 1001, worker: 'b', ttlMs: 100 },
    d,
  );
  const next = {
    ...r,
    plies: [...r.plies, { uci: 'a1a2', spentMs: 1, cpLoss: null }],
  };
  for (const key of ['uci', 'cpLoss']) {
    const altered = structuredClone(next);
    altered.plies[0][key] = key === 'uci' ? 'b1b2' : 1;
    assert.throws(() =>
      apply(
        p,
        c.state,
        {
          kind: 'save',
          expectedRevision: 3,
          now: 1002,
          worker: 'b',
          gameId: r.gameId,
          epoch: 2,
          record: altered,
          interrupted: false,
        },
        d,
      ),
    );
  }
  const saved = apply(
    p,
    c.state,
    {
      kind: 'save',
      expectedRevision: 3,
      now: 1002,
      worker: 'b',
      gameId: r.gameId,
      epoch: 2,
      record: next,
      interrupted: false,
    },
    d,
  );
  assert.equal(saved.state.rows[0].record.plies.length, 2);
  assert.equal(b.state.rows[0].record.plies.length, 1);
});
