import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture.mjs';
import { makePlan } from './plan.mjs';
import { runSlice } from './coordinator.mjs';
function setup() {
  const p = makePlan(fixture());
  let state = null,
    t = 0,
    lose = false,
    calls = 0;
  const store = {
    read: async () => structuredClone(state),
    compareAndSwap: async (_, rev, next) => {
      if ((state?.revision ?? null) !== rev) return false;
      state = structuredClone(next);
      if (lose) {
        lose = false;
        throw Error('lost ack');
      }
      return true;
    },
  };
  const deps = {
    rulesHash: p.config.rulesHash,
    engineHash: p.config.engineHash,
    deadlineSignal: () => new AbortController().signal,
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
    choose: async () => {
      calls++;
      return { kind: 'move', uci: 'a1a2', spentMs: 1 };
    },
  };
  const run = (worker = 'w') =>
    runSlice(p, store, deps, { worker, now: () => t, ttlMs: 100, maxSteps: 1 });
  return {
    p,
    store,
    deps,
    run,
    lose: () => (lose = true),
    advanceTime: (n) => (t += n),
    calls: () => calls,
  };
}
test('E: initialize race, acknowledged claim, lost ack and expiry', async () => {
  const x = setup();
  const init = await Promise.all([x.run('a'), x.run('b')]);
  assert.equal(init.filter((a) => a.status === 'progress').length, 1);
  assert.equal(init.filter((a) => a.status === 'retry').length, 1);
  x.lose();
  assert.equal((await x.run()).status, 'retry');
  assert.equal(x.calls(), 0);
  x.advanceTime(100);
  await x.run();
  const s = await x.store.read();
  assert.equal(s.rows[0].failures, 1);
  assert.equal(s.rows[0].status, 'ready');
  x.advanceTime(1000);
  await x.run();
  assert.equal((await x.store.read()).rows[0].status, 'complete');
  assert.equal(x.calls(), 1);
});
test('E: claim races loser does no work and fatal move stops', async () => {
  const x = setup();
  await x.run();
  const a = await Promise.all([x.run('a'), x.run('b')]);
  assert.equal(a.filter((r) => r.status === 'retry').length, 1);
  assert.equal(x.calls(), 1);
  x.deps.choose = async () => ({ kind: 'move', uci: 'h1h2', spentMs: 0 });
  assert.equal((await x.run()).status, 'stopped');
  assert.equal((await x.run()).status, 'stopped');
});
test('E: reject getter, extra option and noninteger time', async () => {
  const x = setup();
  const base = { worker: 'w', now: () => 0, ttlMs: 10, maxSteps: 1 };
  await assert.rejects(
    runSlice(x.p, x.store, x.deps, { ...base, extra: true }),
    { code: 'INVALID_COORDINATOR' },
  );
  await assert.rejects(
    runSlice(x.p, x.store, x.deps, {
      ...base,
      get now() {
        throw Error('private');
      },
    }),
    { code: 'INVALID_COORDINATOR' },
  );
  await x.run();
  await assert.rejects(
    runSlice(x.p, x.store, x.deps, { ...base, now: () => 0.5 }),
    { code: 'INVALID_COORDINATOR' },
  );
});
