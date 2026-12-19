import { digest } from './plan.mjs';
import { assertState } from './ledger.mjs';
import { inspect, inspectMany } from './game.mjs';
import { evaluateStage } from './evidence.mjs';
const bad = () => {
  throw Object.assign(new Error('Invalid arena view'), {
    code: 'INVALID_VIEW',
  });
};
function checked(plan, state, deps) {
  assertState(plan, state);
  const views = inspectMany(
    plan,
    state.rows.map((r) => r.record),
    deps,
  );
  const vs = state.rows.map((r, i) => {
    const v = views[i];
    if (
      (r.status === 'complete') !== (v.status === 'complete') ||
      (['ready', 'leased'].includes(r.status) && v.status !== 'open')
    )
      bad();
    return v;
  });
  for (const r of state.reports)
    if (
      digest(r) !==
      digest(
        evaluateStage(
          plan,
          r.stage,
          state.rows.slice(0, r.stage).map((x) => x.record),
          deps,
        ),
      )
    )
      bad();
  return vs;
}
export function ownerSummary(plan, state, deps) {
  const vs = checked(plan, state, deps);
  const completed = vs.filter((v) => v.status === 'complete').length,
    scheduled = state.stage;
  return {
    planId: plan.planId,
    speed: plan.config.speed,
    stage: state.stage,
    phase: state.phase,
    completed,
    scheduled,
    failed: state.rows.filter((r) => r.status === 'failed').length,
    percent: Math.floor((100 * completed) / scheduled),
    reports: structuredClone(state.reports),
    games: state.rows.map((r, i) => {
      const g = plan.games[i],
        v = vs[i];
      return {
        gameId: g.gameId,
        index: g.index,
        kind: g.kind,
        leg: g.leg,
        white: g.white,
        black: g.black,
        status: r.status,
        plyCount: v.plyCount,
        result: v.result,
        reason: v.reason,
      };
    }),
  };
}
export function replayAt(plan, state, gameId, ply, deps) {
  checked(plan, state, deps);
  const row = state.rows.find((r) => r.gameId === gameId);
  if (
    !row ||
    !Number.isSafeInteger(ply) ||
    ply < 0 ||
    ply > row.record.plies.length
  )
    bad();
  const availablePlies = row.record.plies.length;
  const r = {
    ...row.record,
    plies: row.record.plies.slice(0, ply),
    flagMs: ply === availablePlies ? row.record.flagMs : null,
  };
  const v = inspect(plan, r, deps);
  return {
    planId: plan.planId,
    gameId,
    ply,
    availablePlies,
    fen: v.fen,
    side: v.side,
    clocks: v.clocks,
    lastUci: ply ? r.plies[ply - 1].uci : null,
    result: v.result,
    reason: v.reason,
  };
}
export function publicProgress(plan, state, deps) {
  const vs = checked(plan, state, deps);
  const completed = vs.filter((v) => v.status === 'complete').length,
    scheduled = state.stage;
  return {
    stage: state.stage,
    phase: state.phase,
    completed,
    scheduled,
    percent: Math.floor((100 * completed) / scheduled),
  };
}
