import { assertPlan, digest, randomWord } from './plan.mjs';
import { inspectMany } from './game.mjs';
const bad = () => {
  throw Object.assign(new Error('Invalid arena evidence'), {
    code: 'INVALID_EVIDENCE',
  });
};
const freeze = (v) => {
  if (v && typeof v === 'object') {
    Object.values(v).forEach(freeze);
    Object.freeze(v);
  }
  return v;
};
export function evaluateStage(plan, stage, records, deps) {
  assertPlan(plan);
  if (
    deps?.rulesHash !== plan.config.rulesHash ||
    deps.engineHash !== plan.config.engineHash
  )
    bad();
  digest(records);
  if (
    ![12, 48, 96].includes(stage) ||
    !Array.isArray(records) ||
    records.length > stage
  )
    bad();
  const games = plan.games.slice(0, stage),
    map = new Map();
  const views = inspectMany(plan, records, deps);
  for (const [i, r] of records.entries()) {
    if (!r || !games.some((g) => g.gameId === r.gameId) || map.has(r.gameId))
      bad();
    map.set(r.gameId, { r, v: views[i] });
  }
  const sections = Object.fromEntries(
    ['duel', 'candidateControl', 'activeControl'].map((k) => [
      k,
      { w: 0, d: 0, l: 0, score: null, measuredPlies: 0, meanCpLoss: null },
    ]),
  );
  const sums = { duel: 0, candidateControl: 0, activeControl: 0 };
  const scores = [];
  let completed = 0;
  for (const g of games) {
    const x = map.get(g.gameId);
    if (!x || x.v.status !== 'complete') {
      scores.push(null);
      continue;
    }
    completed++;
    const first = g.leg === 0 ? 'w' : 'b',
      v =
        x.v.result === '1/2-1/2'
          ? 0.5
          : (x.v.result === '1-0') === (first === 'w')
            ? 1
            : 0;
    scores.push(v);
    const s = sections[g.kind];
    s[v === 1 ? 'w' : v === 0 ? 'l' : 'd']++;
    let side = g.fen.split(' ')[1];
    for (const p of x.r.plies) {
      if (side === first && p.cpLoss !== null) {
        s.measuredPlies++;
        sums[g.kind] += p.cpLoss;
      }
      side = side === 'w' ? 'b' : 'w';
    }
  }
  for (const [k, s] of Object.entries(sections)) {
    const n = s.w + s.d + s.l;
    if (n) s.score = (s.w + 0.5 * s.d) / n;
    if (s.measuredPlies) s.meanCpLoss = sums[k] / s.measuredPlies;
  }
  const D = [],
    C = [];
  for (let i = 0; i < stage; i += 6) {
    const a = scores.slice(i, i + 6);
    if (a.some((x) => x === null)) continue;
    D.push((a[0] + a[1]) / 2 - 0.5);
    C.push((a[2] + a[3] - a[4] - a[5]) / 2);
  }
  const report = {
    planId: plan.planId,
    stage,
    scheduled: stage,
    completed,
    blocks: D.length,
    ...sections,
    direct: null,
    control: null,
    verdict: 'incomplete',
  };
  if (completed !== stage) return freeze(report);
  report.verdict = 'extend';
  if (stage === 12) return freeze(report);
  // Each opening is a paired cluster; use common resamples, both colors, and frozen two-look multiplicity adjustment.
  const n = D.length,
    B = plan.config.policy.bootstrapSamples,
    seed = digest([plan.planId, stage, 'paired-bootstrap-v1']),
    ds = [],
    cs = [];
  for (let b = 0; b < B; b++) {
    let d = 0,
      c = 0;
    for (let i = 0; i < n; i++) {
      const j = Math.floor((randomWord(seed, b * n + i) * n) / 4294967296);
      d += D[j];
      c += C[j];
    }
    ds.push(d / n);
    cs.push(c / n);
  }
  const q = plan.config.policy.alpha / 8;
  const endpoint = (values, samples) => {
    samples.sort((a, b) => a - b);
    const p = (q) => {
      const x = (B - 1) * q,
        l = Math.floor(x),
        h = Math.ceil(x);
      return samples[l] + (samples[h] - samples[l]) * (x - l);
    };
    return {
      estimate: values.reduce((a, b) => a + b, 0) / n,
      lower: p(q),
      upper: p(1 - q),
      degenerate: values.every((x) => x === values[0]),
    };
  };
  report.direct = endpoint(D, ds);
  report.control = endpoint(C, cs);
  const pairs = [
    [report.direct, plan.config.policy.directMargin],
    [report.control, plan.config.policy.controlMargin],
  ];
  if (pairs.some(([e, m]) => !e.degenerate && e.upper < -m))
    report.verdict = 'regression';
  else if (stage === 96)
    report.verdict = pairs.every(([e, m]) => !e.degenerate && e.lower >= -m)
      ? 'support'
      : 'inconclusive';
  return freeze(report);
}
