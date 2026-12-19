import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fixture } from './fixture.mjs';
import { makePlan, digest, assertPlan, gamesFor } from './plan.mjs';
import { startRecord, inspect, advance } from './game.mjs';
import { apply, makeState } from './ledger.mjs';
import { evaluateStage } from './evidence.mjs';
import { runSlice } from './coordinator.mjs';
import { publicProgress, replayAt } from './views.mjs';
// Scripted board only; moves are synthetic, not actual chess positions or results.
function adapters(p) {
  return {
    rulesHash: p.config.rulesHash,
    engineHash: p.config.engineHash,
    deadlineSignal: () => new AbortController().signal,
    createBoard(fen) {
      let n = 0;
      const first = fen.split(' ')[1];
      const turn = () => (n % 2 ? (first === 'w' ? 'b' : 'w') : first);
      return {
        fen: () => fen.replace(/ [wb] /, ` ${turn()} `),
        turn,
        moves: () => [{ from: 'a1', to: 'a2' }],
        move: () => {
          n++;
          return true;
        },
        isCheckmate: () => false,
        isDraw: () => n === 2,
      };
    },
    choose: async (x) => ({ kind: 'move', uci: x.legalUci[0], spentMs: 1 }),
    measure: () => 0,
    flagResult: ({ side }) => (side === 'w' ? '0-1' : '1-0'),
  };
}
const make = (seed, speed = 'rapid') => {
  const c = fixture();
  c.seed = seed;
  c.speed = speed;
  return makePlan(c);
};
function store() {
  let state = null,
    loss = false;
  return {
    read: async () => JSON.parse(JSON.stringify(state)),
    compareAndSwap: async (_, rev, next) => {
      if ((state?.revision ?? null) !== rev) return false;
      assert.equal(next.revision, rev === null ? 0 : rev + 1);
      state = JSON.parse(JSON.stringify(next));
      if (loss) {
        loss = false;
        throw Error('synthetic lost acknowledgement');
      }
      return true;
    },
    lose: () => (loss = true),
  };
}
async function tournament(p, faults) {
  const d = adapters(p),
    s = store();
  let now = 0;
  const run = (worker = 'a') =>
    runSlice(p, s, d, { worker, now: () => now, ttlMs: 100, maxSteps: 2 });
  await run();
  if (faults) {
    s.lose();
    assert.equal((await run()).status, 'retry');
    now = 100;
    assert.equal((await run()).status, 'progress');
    now = 1100;
    const a = await Promise.all([run('a'), run('b')]);
    assert.equal(a.filter((x) => x.status === 'retry').length, 1);
    const original = d.choose;
    let first = true;
    d.choose = async (x) => {
      if (first) {
        first = false;
        return { kind: 'interrupted' };
      }
      return original(x);
    };
  }
  let saved12 = null;
  for (let i = 0; i < 125; i++) {
    now += 3000;
    const r = await run(i % 2 ? 'a' : 'b');
    if (r.status === 'extended' && r.stage === 48) {
      const st = await s.read();
      saved12 = digest(st.rows.slice(0, 12).map((x) => x.record));
      assert.equal(publicProgress(p, st, d).percent, 25);
    }
    if (r.status === 'finished') {
      const st = await s.read();
      assert.equal(st.stage, 96);
      assert.equal(st.rows.length, 96);
      assert.equal(new Set(st.rows.map((x) => x.gameId)).size, 96);
      assert.equal(saved12, digest(st.rows.slice(0, 12).map((x) => x.record)));
      assert.equal(
        st.rows.every((x) => x.record.plies.length === 2),
        true,
      );
      assert.equal(st.reports.at(-1).verdict, 'inconclusive');
      assert.equal(publicProgress(p, st, d).percent, 100);
      assert.equal(replayAt(p, st, p.games[0].gameId, 1, d).result, null);
      return { records: st.rows.map((x) => x.record), reports: st.reports };
    }
  }
  assert.fail('bounded tournament did not finish');
}
test('G1: full 12/48/96 clean vs crash, lost ack, two workers, interrupted first turn and JSON resume', async () => {
  const p = make('recovery1');
  const clean = await tournament(p, false),
    recovered = await tournament(p, true);
  assert.deepEqual(recovered, clean);
  assert.equal(digest(recovered), digest(clean));
});
function flagRecords(p, stage, score) {
  return p.games.slice(0, stage).map((g) => {
    const desired = score(g),
      firstSide = g.leg === 0 ? 'w' : 'b';
    const winner = desired === 1 ? firstSide : firstSide === 'w' ? 'b' : 'w';
    const r = startRecord(p, g.gameId);
    if (desired === 0.5) {
      r.plies = [
        { uci: 'a1a2', spentMs: 0, cpLoss: null },
        { uci: 'a1a2', spentMs: 0, cpLoss: null },
      ];
      return r;
    }
    if (winner === 'w') r.plies = [{ uci: 'a1a2', spentMs: 0, cpLoss: null }];
    r.flagMs = p.config.initialMs;
    return r;
  });
}
test('G2: speed and artifact isolation, frozen margins, support and regression, reference percentile', () => {
  const p = make('support2'),
    d = adapters(p);
  for (const speed of ['blitz', 'bullet']) {
    const q = make('support2', speed);
    assert.notEqual(q.planId, p.planId);
    assert.throws(() =>
      inspect(q, startRecord(p, p.games[0].gameId), adapters(q)),
    );
  }
  for (const change of [
    (x) => (x.config.policy.alpha = 0.01),
    (x) => (x.games[0].white = 'foreign'),
    (x) => (x.config.control.hash = '1'.repeat(64)),
  ]) {
    const x = structuredClone(p);
    change(x);
    assert.throws(() => assertPlan(x));
  }
  for (const stage of [12, 48, 96]) {
    const a = gamesFor(p, stage);
    for (let i = 0; i < stage; i += 2) {
      assert.equal(a[i].white, a[i + 1].black);
      assert.equal(a[i].fen, a[i + 1].fen);
    }
  }
  const support = flagRecords(p, 96, (g) =>
    g.kind === 'activeControl' ? 0 : g.block % 2 ? 0.5 : 1,
  );
  const report = evaluateStage(p, 96, support, d);
  assert.equal(report.verdict, 'support');
  assert.equal(report.direct.estimate, 0.25);
  assert.equal(report.control.estimate, 0.75);
  const samples = [],
    n = 16,
    B = p.config.policy.bootstrapSamples,
    seed = digest([p.planId, 96, 'paired-bootstrap-v1']);
  for (let b = 0; b < B; b++) {
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const word = createHash('sha256')
        .update(JSON.stringify([seed, b * n + i]))
        .digest()
        .readUInt32BE();
      const idx = Math.floor((word * n) / 2 ** 32);
      sum += idx % 2 ? 0 : 0.5;
    }
    samples.push(sum / n);
  }
  samples.sort((a, b) => a - b);
  const q = p.config.policy.alpha / 8,
    x = (B - 1) * q,
    l = Math.floor(x);
  assert.equal(
    report.direct.lower,
    samples[l] + (samples[Math.ceil(x)] - samples[l]) * (x - l),
  );
  const regression = flagRecords(p, 48, (g) =>
    g.kind === 'duel' ? (g.block === 0 ? 0.5 : 0) : 0.5,
  );
  assert.equal(evaluateStage(p, 48, regression, d).verdict, 'regression');
});
test('G3/G4: cap, unresolved flag, illegal adapter, wrong hash, privacy, stale epoch', async () => {
  for (const mode of ['cap', 'flag', 'illegal']) {
    const c = fixture();
    c.seed = 'fault-' + mode;
    if (mode === 'cap') c.maxPlies = 1;
    const p = makePlan(c),
      d = adapters(p),
      s = store();
    if (mode === 'flag') {
      delete d.flagResult;
      d.choose = async () => ({
        kind: 'move',
        uci: 'a1a2',
        spentMs: c.initialMs,
      });
    }
    if (mode === 'illegal') {
      const create = d.createBoard;
      d.createBoard = (fen) => ({ ...create(fen), move: () => false });
    }
    const run = () =>
      runSlice(p, s, d, { worker: 'a', now: () => 0, ttlMs: 100, maxSteps: 2 });
    await run();
    assert.equal((await run()).status, 'stopped');
    const st = await s.read();
    assert.deepEqual(publicProgress(p, st, d), {
      stage: 12,
      phase: 'stopped',
      completed: 0,
      scheduled: 12,
      percent: 0,
    });
    assert.equal((await run()).status, 'stopped');
    assert.throws(() =>
      inspect(p, startRecord(p, p.games[0].gameId), {
        ...d,
        rulesHash: 'wrong',
      }),
    );
    const fresh = makeState(p);
    const a = apply(
      p,
      fresh,
      { kind: 'claim', expectedRevision: 0, now: 0, worker: 'a', ttlMs: 1 },
      d,
    );
    assert.equal(
      apply(
        p,
        a.state,
        {
          kind: 'fail',
          expectedRevision: 1,
          now: 1,
          worker: 'a',
          gameId: a.claim.gameId,
          epoch: 1,
          fatal: false,
        },
        d,
      ).outcome,
      'stale',
    );
    assert.equal(fresh.revision, 0);
  }
});
test('G: first-turn clock adjudication, duplicate save and immutable prior snapshot', async () => {
  const p = make('timeout5'),
    d = adapters(p),
    s = makeState(p);
  d.choose = async () => ({
    kind: 'move',
    uci: 'a1a2',
    spentMs: p.config.initialMs,
  });
  const a = apply(
    p,
    s,
    { kind: 'claim', expectedRevision: 0, now: 0, worker: 'a', ttlMs: 10 },
    d,
  );
  const x = await advance(p, a.claim.record, d, { maxSteps: 1 });
  assert.equal(x.view.result, '0-1');
  const cmd = {
    kind: 'save',
    expectedRevision: 1,
    now: 1,
    worker: 'a',
    gameId: a.claim.gameId,
    epoch: 1,
    record: x.record,
    interrupted: false,
  };
  const b = apply(p, a.state, cmd, d);
  assert.equal(b.state.rows[0].status, 'complete');
  assert.equal(apply(p, b.state, cmd, d).outcome, 'stale');
  assert.equal(a.state.rows[0].record.flagMs, null);
});
