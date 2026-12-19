import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture.mjs';
import { makePlan } from './plan.mjs';
import { advance, inspect, startRecord } from './game.mjs';
import { apply, makeState, assertState } from './ledger.mjs';
import { runSlice } from './coordinator.mjs';
import { evaluateStage } from './evidence.mjs';
import { Chess } from '../rules-src/chess-compat.mjs';
const p = makePlan(fixture()),
  r = startRecord(p, p.games[0].gameId);
const deps = {
  rulesHash: p.config.rulesHash,
  engineHash: p.config.engineHash,
  createBoard: (fen) => new Chess(fen),
  choose: () => ({ kind: 'interrupted' }),
  deadlineSignal: () => AbortSignal.timeout(1000),
};
test('answer accessors are never invoked', async () => {
  let reads = 0;
  await assert.rejects(
    advance(
      p,
      r,
      {
        ...deps,
        choose: () => ({
          get kind() {
            reads++;
            return 'interrupted';
          },
        }),
      },
      { maxSteps: 1 },
    ),
  );
  assert.equal(reads, 0);
});
test('adapter cannot spoof a public error', () => {
  assert.throws(
    () =>
      inspect(p, r, {
        ...deps,
        createBoard() {
          throw Object.assign(Error('private'), { code: 'INVALID_GAME' });
        },
      }),
    { message: 'Invalid arena game' },
  );
});
test('command tags are strings', () =>
  assert.throws(
    () =>
      apply(
        p,
        makeState(p),
        { kind: ['claim'], worker: 'w', ttlMs: 5, now: 1, expectedRevision: 0 },
        deps,
      ),
    { code: 'INVALID_STATE' },
  ));
test('unearned lease epochs rejected', () => {
  const s = makeState(p);
  s.rows[0].epoch = 5;
  assert.throws(() => assertState(p, s));
});
test('empty evidence still requires pinned hashes', () =>
  assert.throws(() =>
    evaluateStage(p, 12, [], { ...deps, engineHash: 'wrong' }),
  ));
test('invalid dependencies cannot initialize a run', async () => {
  let writes = 0;
  await assert.rejects(
    runSlice(
      p,
      {
        read: async () => null,
        compareAndSwap: async () => {
          writes++;
          return true;
        },
      },
      { ...deps, rulesHash: 'wrong' },
      { worker: 'w', now: () => 1, ttlMs: 10, maxSteps: 1 },
    ),
  );
  assert.equal(writes, 0);
});
test('missing deadline prevents move selection', async () => {
  let s = makeState(p),
    calls = 0;
  await runSlice(
    p,
    {
      read: async () => structuredClone(s),
      compareAndSwap: async (_, rev, next) => {
        s = next;
        return true;
      },
    },
    {
      ...deps,
      deadlineSignal: () => null,
      choose() {
        calls++;
        return { kind: 'interrupted' };
      },
    },
    { worker: 'w', now: () => 1, ttlMs: 10, maxSteps: 1 },
  );
  assert.equal(calls, 0);
});
test('non-boolean board flags cannot manufacture a result', () => {
  const broken = {
    ...deps,
    createBoard(fen) {
      const b = new Chess(fen);
      b.isDraw = () => 0;
      return b;
    },
  };
  assert.throws(() => inspect(p, r, broken), { code: 'INVALID_GAME' });
});
