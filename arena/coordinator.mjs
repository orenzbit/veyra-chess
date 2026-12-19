import { assertPlan, digest } from './plan.mjs';
import { advance, inspectMany } from './game.mjs';
import { makeState, assertState, apply, makeRow } from './ledger.mjs';
import { evaluateStage } from './evidence.mjs';
const bad = () => {
  throw Object.assign(new Error('Invalid arena coordinator input'), {
    code: 'INVALID_COORDINATOR',
  });
};
const retry = () => ({ status: 'retry', stage: null, revision: null });
const answer = (status, s) => ({
  status,
  stage: s.stage,
  revision: s.revision,
});
function verify(plan, s, deps) {
  assertState(plan, s);
  const views = inspectMany(
    plan,
    s.rows.map((r) => r.record),
    deps,
  );
  for (const [i, r] of s.rows.entries()) {
    const v = views[i];
    if (
      (r.status === 'complete') !== (v.status === 'complete') ||
      (['ready', 'leased'].includes(r.status) && v.status !== 'open')
    )
      bad();
  }
  for (const r of s.reports) {
    const actual = evaluateStage(
      plan,
      r.stage,
      s.rows.slice(0, r.stage).map((x) => x.record),
      deps,
    );
    if (digest(r) !== digest(actual)) bad();
  }
}
export async function runSlice(plan, store, deps, options) {
  assertPlan(plan);
  if (
    deps?.rulesHash !== plan.config.rulesHash ||
    deps.engineHash !== plan.config.engineHash ||
    typeof deps.createBoard !== 'function' ||
    typeof deps.choose !== 'function' ||
    typeof deps.deadlineSignal !== 'function'
  )
    bad();
  if (!options || Object.getPrototypeOf(options) !== Object.prototype) bad();
  const keys = Reflect.ownKeys(options);
  if (
    keys.some(
      (k) => !['worker', 'now', 'ttlMs', 'maxSteps', 'signal'].includes(k),
    ) ||
    !['worker', 'now', 'ttlMs', 'maxSteps'].every((k) => keys.includes(k))
  )
    bad();
  for (const k of keys) {
    const d = Object.getOwnPropertyDescriptor(options, k);
    if (!d.enumerable || !Object.hasOwn(d, 'value')) bad();
  }
  const { worker, now, ttlMs, maxSteps, signal } = options;
  if (signal !== undefined && !(signal instanceof AbortSignal)) bad();
  if (
    typeof worker !== 'string' ||
    !/^[a-zA-Z0-9_-]{1,64}(?![\s\S])/.test(worker) ||
    typeof now !== 'function' ||
    !Number.isSafeInteger(ttlMs) ||
    ttlMs < 1 ||
    ttlMs > 300000 ||
    !Number.isSafeInteger(maxSteps) ||
    maxSteps < 1 ||
    maxSteps > 64
  )
    bad();
  const time = () => {
    let n;
    try {
      n = now();
    } catch {
      bad();
    }
    if (!Number.isSafeInteger(n) || n < 0) bad();
    return n;
  };
  const write = async (old, next, status) => {
    try {
      return (await store.compareAndSwap(plan.planId, old, next)) === true
        ? answer(status, next)
        : retry();
    } catch {
      return retry();
    }
  };
  let s;
  try {
    s = await store.read(plan.planId);
  } catch {
    return retry();
  }
  if (s === null) time();
  if (s === null) return write(null, makeState(plan), 'progress');
  verify(plan, s, deps);
  if (s.phase !== 'running') return answer(s.phase, s);
  if (s.rows.every((r) => r.status === 'complete')) {
    const report = evaluateStage(
      plan,
      s.stage,
      s.rows.map((r) => r.record),
      deps,
    );
    if (report.verdict === 'incomplete') bad();
    const next = structuredClone(s);
    next.reports.push(report);
    next.revision++;
    if (!Number.isSafeInteger(next.revision)) bad();
    let status = 'finished';
    if (report.verdict === 'extend') {
      const target = s.stage === 12 ? 48 : s.stage === 48 ? 96 : null;
      if (target === null) bad();
      next.rows.push(
        ...plan.games
          .slice(s.stage, target)
          .map((g) => makeRow(plan, g.gameId)),
      );
      next.stage = target;
      status = 'extended';
    } else next.phase = 'finished';
    assertState(plan, next);
    return write(s.revision, next, status);
  }
  const claim = apply(
    plan,
    s,
    { kind: 'claim', expectedRevision: s.revision, now: time(), worker, ttlMs },
    deps,
  );
  if (claim.outcome === 'idle') return answer('busy', s);
  if (claim.outcome !== 'claimed')
    return write(
      s.revision,
      claim.state,
      claim.outcome === 'stopped' ? 'stopped' : 'progress',
    );
  const ack = await write(s.revision, claim.state, 'progress');
  if (ack.status === 'retry') return ack;
  const { gameId, epoch, record } = claim.claim;
  const until = claim.state.rows.find((r) => r.gameId === gameId).lease.until;
  const before = time();
  if (before >= until) return retry();
  const ac = new AbortController();
  const sources = [];
  let result,
    fatal = false;
  const abort = () => ac.abort();
  try {
    const deadline = deps.deadlineSignal(until - before);
    if (!(deadline instanceof AbortSignal)) return retry();
    for (const x of [signal, deadline])
      if (x) {
        sources.push(x);
        if (x.aborted) abort();
        else x.addEventListener('abort', abort, { once: true });
      }
    result = await advance(plan, record, deps, { maxSteps, signal: ac.signal });
  } catch {
    fatal = true;
  } finally {
    for (const x of sources) x.removeEventListener('abort', abort);
  }
  if (time() >= until) return retry();
  let latest;
  try {
    latest = await store.read(plan.planId);
  } catch {
    return retry();
  }
  if (latest === null) return retry();
  verify(plan, latest, deps);
  const row = latest.rows.find((r) => r.gameId === gameId);
  const t = time();
  if (
    latest.phase !== 'running' ||
    !row ||
    row.status !== 'leased' ||
    row.lease.worker !== worker ||
    row.epoch !== epoch ||
    row.lease.until !== until ||
    latest.revision < claim.state.revision ||
    t >= row.lease.until ||
    digest(row.record) !== digest(record)
  )
    return retry();
  const cmd = {
    kind: fatal ? 'fail' : 'save',
    expectedRevision: latest.revision,
    now: t,
    worker,
    gameId,
    epoch,
    ...(fatal
      ? { fatal: true }
      : { record: result.record, interrupted: result.interrupted }),
  };
  const next = apply(plan, latest, cmd, deps);
  if (next.outcome === 'stale') return retry();
  return write(
    latest.revision,
    next.state,
    next.outcome === 'stopped' ? 'stopped' : 'progress',
  );
}
