import { assertPlan, digest } from './plan.mjs';
import { inspect, startRecord } from './game.mjs';
const bad = () => {
  throw Object.assign(new Error('Invalid arena state'), {
    code: 'INVALID_STATE',
  });
};
const shape = (v, k) => {
  if (
    !v ||
    typeof v !== 'object' ||
    Array.isArray(v) ||
    Object.keys(v).length !== k.length ||
    k.some((x) => !Object.hasOwn(v, x))
  )
    bad();
};
const nat = (v, max = Number.MAX_SAFE_INTEGER) => {
  if (!Number.isSafeInteger(v) || v < 0 || v > max) bad();
  return v;
};
const id = (v) => {
  if (typeof v !== 'string' || !/^[a-zA-Z0-9_-]{1,64}(?![\s\S])/.test(v)) bad();
};
const bool = (v) => {
  if (typeof v !== 'boolean') bad();
};
const stages = [12, 48, 96];
export function makeRow(plan, gameId) {
  return {
    gameId,
    status: 'ready',
    record: startRecord(plan, gameId),
    failures: 0,
    notBefore: 0,
    lease: null,
    epoch: 0,
  };
}
export function makeState(plan) {
  assertPlan(plan);
  return {
    planId: plan.planId,
    revision: 0,
    stage: 12,
    phase: 'running',
    rows: plan.games.slice(0, 12).map((g) => makeRow(plan, g.gameId)),
    reports: [],
  };
}
function recordShape(r, plan, g) {
  shape(r, ['planId', 'gameId', 'plies', 'flagMs']);
  if (
    r.planId !== plan.planId ||
    r.gameId !== g ||
    !Array.isArray(r.plies) ||
    r.plies.length > plan.config.maxPlies
  )
    bad();
  if (r.flagMs !== null) nat(r.flagMs);
  for (const p of r.plies) {
    shape(p, ['uci', 'spentMs', 'cpLoss']);
    if (
      typeof p.uci !== 'string' ||
      !/^[a-h][1-8][a-h][1-8][qrbn]?(?![\s\S])/.test(p.uci)
    )
      bad();
    nat(p.spentMs);
    if (
      p.cpLoss !== null &&
      (typeof p.cpLoss !== 'number' || p.cpLoss < 0 || p.cpLoss > 100000)
    )
      bad();
  }
}
function reportShape(r, plan, stage) {
  shape(r, [
    'planId',
    'stage',
    'scheduled',
    'completed',
    'blocks',
    'duel',
    'candidateControl',
    'activeControl',
    'direct',
    'control',
    'verdict',
  ]);
  if (
    r.planId !== plan.planId ||
    r.stage !== stage ||
    r.scheduled !== stage ||
    r.completed !== stage ||
    r.blocks !== stage / 6 ||
    !['extend', 'regression', 'support', 'inconclusive'].includes(r.verdict)
  )
    bad();
  for (const s of [r.duel, r.candidateControl, r.activeControl]) {
    shape(s, ['w', 'd', 'l', 'score', 'measuredPlies', 'meanCpLoss']);
    for (const k of ['w', 'd', 'l', 'measuredPlies']) nat(s[k]);
    if (
      s.w + s.d + s.l !== stage / 3 ||
      s.score !== (s.w + 0.5 * s.d) / (stage / 3) ||
      (s.measuredPlies === 0
        ? s.meanCpLoss !== null
        : typeof s.meanCpLoss !== 'number' ||
          s.meanCpLoss < 0 ||
          s.meanCpLoss > 100000)
    )
      bad();
  }
  for (const e of [r.direct, r.control]) {
    if (stage === 12) {
      if (e !== null) bad();
    } else {
      shape(e, ['estimate', 'lower', 'upper', 'degenerate']);
      bool(e.degenerate);
      for (const k of ['estimate', 'lower', 'upper'])
        if (typeof e[k] !== 'number' || Math.abs(e[k]) > 1) bad();
      if (e.lower > e.upper) bad();
    }
  }
  if (
    (stage === 12 && r.verdict !== 'extend') ||
    (stage === 48 && !['extend', 'regression'].includes(r.verdict)) ||
    (stage === 96 && r.verdict === 'extend')
  )
    bad();
}
export function assertState(plan, state) {
  assertPlan(plan);
  digest(state);
  shape(state, ['planId', 'revision', 'stage', 'phase', 'rows', 'reports']);
  const { stage, phase, rows, reports } = state;
  if (
    state.planId !== plan.planId ||
    !stages.includes(stage) ||
    !['running', 'stopped', 'finished'].includes(phase) ||
    !Array.isArray(rows) ||
    rows.length !== stage ||
    !Array.isArray(reports)
  )
    bad();
  nat(state.revision);
  const n = stages.indexOf(stage);
  if (reports.length !== n + (phase === 'finished' ? 1 : 0)) bad();
  reports.forEach((r, i) => {
    reportShape(r, plan, stages[i]);
    if (i < n !== (r.verdict === 'extend')) bad();
  });
  let failed = 0,
    minRevision = reports.length;
  rows.forEach((r, i) => {
    shape(r, [
      'gameId',
      'status',
      'record',
      'failures',
      'notBefore',
      'lease',
      'epoch',
    ]);
    if (
      r.gameId !== plan.games[i].gameId ||
      !['ready', 'leased', 'complete', 'failed'].includes(r.status)
    )
      bad();
    recordShape(r.record, plan, r.gameId);
    nat(r.failures, plan.config.maxAttempts);
    nat(r.epoch);
    minRevision += r.epoch + (r.epoch - (r.status === 'leased' ? 1 : 0));
    if (
      r.failures > r.epoch ||
      (!r.epoch &&
        (r.status !== 'ready' ||
          r.record.plies.length ||
          r.record.flagMs !== null ||
          r.notBefore)) ||
      (r.status === 'leased' && (!r.lease?.until || r.failures >= r.epoch))
    )
      bad();
    nat(r.notBefore);
    if (r.status === 'leased') {
      shape(r.lease, ['worker', 'epoch', 'until']);
      id(r.lease.worker);
      nat(r.lease.until);
      if (r.lease.epoch !== r.epoch || !r.epoch || r.notBefore !== 0) bad();
    } else if (r.lease !== null) bad();
    if (r.status === 'failed') failed++;
    else if (r.failures >= plan.config.maxAttempts) bad();
    if (r.status !== 'ready' && r.notBefore !== 0) bad();
    if (
      (phase === 'finished' || i < (n ? stages[n - 1] : 0)) &&
      r.status !== 'complete'
    )
      bad();
    if (
      r.status === 'complete' &&
      r.record.plies.length === 0 &&
      r.record.flagMs === null
    )
      bad();
  });
  if (minRevision > state.revision) bad();
  if ((phase === 'stopped') !== failed > 0) bad();
  return true;
}
export function apply(plan, state, cmd, deps) {
  assertState(plan, state);
  digest(cmd);
  const common = ['kind', 'expectedRevision', 'now', 'worker'];
  const extras = {
    claim: ['ttlMs'],
    save: ['gameId', 'epoch', 'record', 'interrupted'],
    fail: ['gameId', 'epoch', 'fatal'],
  };
  if (!cmd || typeof cmd.kind !== 'string' || !Object.hasOwn(extras, cmd.kind))
    bad();
  shape(cmd, [...common, ...extras[cmd.kind]]);
  nat(cmd.expectedRevision);
  nat(cmd.now);
  id(cmd.worker);
  if (cmd.kind === 'claim') {
    nat(cmd.ttlMs, 300000);
    if (!cmd.ttlMs) bad();
  } else {
    if (!plan.games.some((g) => g.gameId === cmd.gameId)) bad();
    nat(cmd.epoch);
    if (cmd.kind === 'save') {
      recordShape(cmd.record, plan, cmd.gameId);
      bool(cmd.interrupted);
    } else bool(cmd.fatal);
  }
  const unchanged = (outcome) => ({ state, outcome, claim: null });
  if (state.revision !== cmd.expectedRevision) return unchanged('stale');
  if (state.phase !== 'running') return unchanged('stopped');
  const s = structuredClone(state);
  const finish = (outcome, claim = null) => {
    s.revision = nat(s.revision + 1);
    assertState(plan, s);
    return { state: s, outcome, claim };
  };
  const stop = (r) => {
    r.status = 'failed';
    r.lease = null;
    r.notBefore = 0;
    s.phase = 'stopped';
    return 'stopped';
  };
  const backoff = (r) => {
    r.failures = nat(r.failures + 1);
    if (r.failures >= plan.config.maxAttempts) return stop(r);
    r.status = 'ready';
    r.lease = null;
    r.notBefore = nat(cmd.now + Math.min(60000, 1000 * 2 ** (r.failures - 1)));
    return 'deferred';
  };
  if (cmd.kind === 'claim') {
    const expired = s.rows.find(
      (r) => r.status === 'leased' && cmd.now >= r.lease.until,
    );
    if (expired) return finish(backoff(expired));
    const r = s.rows.find(
      (r) => r.status === 'ready' && r.notBefore <= cmd.now,
    );
    if (!r) return unchanged('idle');
    r.status = 'leased';
    r.epoch = nat(r.epoch + 1);
    r.notBefore = 0;
    r.lease = {
      worker: cmd.worker,
      epoch: r.epoch,
      until: nat(cmd.now + cmd.ttlMs),
    };
    return finish('claimed', {
      gameId: r.gameId,
      epoch: r.epoch,
      record: structuredClone(r.record),
    });
  }
  const r = s.rows.find((r) => r.gameId === cmd.gameId);
  if (
    !r ||
    r.status !== 'leased' ||
    r.epoch !== cmd.epoch ||
    r.lease.worker !== cmd.worker ||
    cmd.now >= r.lease.until
  )
    return unchanged('stale');
  if (cmd.kind === 'fail') return finish(cmd.fatal ? stop(r) : backoff(r));
  const old = r.record,
    next = cmd.record;
  const oldView = inspect(plan, old, deps),
    view = inspect(plan, next, deps);
  if (
    oldView.status !== 'open' ||
    next.plies.length < old.plies.length ||
    next.plies.length - old.plies.length > 64 ||
    digest(next.plies.slice(0, old.plies.length)) !== digest(old.plies) ||
    (!cmd.interrupted &&
      next.plies.length === old.plies.length &&
      next.flagMs === null) ||
    (cmd.interrupted && view.status !== 'open')
  )
    bad();
  r.record = structuredClone(next);
  r.lease = null;
  r.notBefore = 0;
  if (view.status === 'complete') {
    r.status = 'complete';
    return finish('saved');
  }
  if (view.status !== 'open') return finish(stop(r));
  if (cmd.interrupted) return finish(backoff(r));
  r.status = 'ready';
  return finish('saved');
}
