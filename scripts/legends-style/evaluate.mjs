// Protocol, improvement rounds (validation only) and the one-time holdout.
// Usage: evaluate.mjs rounds | evaluate.mjs holdout
import { readFile, writeFile, access } from 'node:fs/promises';
import { Chess, rng } from './core.mjs';
import { train, probabilities } from './style.mjs';
import { SYNTHETIC, SEED } from './generate.mjs';
import { splitGames } from './split.mjs';
import { chooseBotMoveTimed } from '../../dist/src/bot-engine.js';

const DIR = 'docs/legends-style';
// Frozen before round 0.
export const PROTOCOL = {
  primary: 'mean over players of Top-1(own profile) - Top-1(population), validation, ply >= 20, choice positions',
  accept: 'paired group bootstrap 95% CI lower bound of (candidate - previous) primary > 0',
  stop: 'two consecutive rejected rounds, or five rounds', seed: SEED, bootstrap: 1000,
};
const ROUNDS = [
  { name: 'v0', hypothesis: 'one weight vector per player, strong shrinkage (lambda 5)', config: { lambda: 5, byPhase: false } },
  { name: 'R1', hypothesis: 'lambda 5 over-shrinks: lambda 1 raises the primary metric', change: { lambda: 1 } },
  { name: 'R2', hypothesis: 'preferences differ by phase: separate middlegame and endgame weights', change: { byPhase: true } },
  { name: 'R3', hypothesis: 'lambda 1 under-shrinks: lambda 0.2 raises the primary metric', change: { lambda: 0.2 } },
  { name: 'R4', hypothesis: 'small samples need more pull to population: lambda 20', change: { lambda: 20 } },
  { name: 'R5', hypothesis: 'lambda 2 is a better middle', change: { lambda: 2 } },
];

const load = async () => splitGames((await Promise.all(SYNTHETIC.map(async (p) => JSON.parse(await readFile(`work/legends-style/${p.id}.games.json`, 'utf8'))))).flat(), { seed: SEED });

function fit(games, { lambda, byPhase }) {
  const tr = games.filter((g) => g.partition === 'train').flatMap((g) => g.examples.map((e) => ({ ...e, player: g.player })));
  const phases = byPhase ? ['opening', 'middle', 'end'] : ['all'];
  const model = {};
  for (const ph of phases) {
    const rows = tr.filter((e) => ph === 'all' || e.phase === ph);
    const population = train(rows, { lambda: 1 });
    model[ph] = { population };
    for (const p of SYNTHETIC) model[ph][p.id] = train(rows.filter((e) => e.player === p.id), { prior: population, lambda });
  }
  return (who, e) => model[byPhase ? e.phase : 'all'][who];
}

// Probability-aware hit: ties share the credit, so list order never decides.
function hit(p, candidates, chosen, k) {
  const i = candidates.findIndex((c) => c.uci === chosen);
  if (i < 0) return 0;
  const above = p.filter((v) => v > p[i] + 1e-12).length;
  const tied = p.filter((v) => Math.abs(v - p[i]) <= 1e-12).length;
  return Math.max(0, Math.min(1, (k - above) / tied));
}

function rows(games, partition, weightsFor) {
  const ids = SYNTHETIC.map((p) => p.id);
  return games.filter((g) => g.partition === partition).flatMap((g) => g.examples.map((e) => {
    const n = e.candidates.length;
    const i = e.candidates.findIndex((c) => c.uci === e.chosen);
    const models = {
      own: weightsFor(g.player, e), population: weightsFor('population', e),
      wrong: weightsFor(ids[(ids.indexOf(g.player) + 1) % ids.length], e),
    };
    const out = { player: g.player, group: g.group, color: e.color, phase: e.phase, ply: e.ply, forced: e.legal === 1, choice: n > 1, covered: i >= 0 };
    for (const [name, w] of Object.entries(models)) {
      const p = probabilities(w, e.candidates);
      out[name] = { top1: hit(p, e.candidates, e.chosen, 1), top3: hit(p, e.candidates, e.chosen, 3), nll: i < 0 ? null : -Math.log(p[i]) };
    }
    // No style: the engine's best score, ties shared.
    const engine = e.candidates.map((c) => c.score);
    out.noStyle = { top1: hit(engine, e.candidates, e.chosen, 1), top3: hit(engine, e.candidates, e.chosen, 3), nll: i < 0 ? null : Math.log(n) };
    return out;
  }));
}

const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const main = (r) => r.filter((x) => x.ply >= 20 && x.choice);
const byPlayer = (r, f) => mean(SYNTHETIC.map((p) => mean(r.filter((x) => x.player === p.id).map(f))).filter((v) => v !== null));
const primary = (r) => byPlayer(r, (x) => x.own.top1 - x.population.top1);

function bootstrap(r, statistic) {
  const groups = [...new Set(r.map((x) => x.group))].sort();
  const bucket = new Map(groups.map((g) => [g, []]));
  r.forEach((x, i) => bucket.get(x.group).push(i));
  const random = rng(SEED);
  const values = [];
  for (let b = 0; b < PROTOCOL.bootstrap; b++) {
    const idx = groups.flatMap(() => bucket.get(groups[Math.floor(random() * groups.length)]));
    values.push(statistic(idx));
  }
  values.sort((a, b) => a - b);
  return [values[Math.floor(values.length * 0.025)], values[Math.floor(values.length * 0.975)]];
}

function summary(r) {
  const block = (s) => {
    const o = { positions: s.length, games: new Set(s.map((x) => x.group)).size, coverage: mean(s.map((x) => Number(x.covered))) };
    for (const m of ['own', 'population', 'wrong', 'noStyle']) {
      o[m] = { top1: mean(s.map((x) => x[m].top1)), top3: mean(s.map((x) => x[m].top3)), nll: mean(s.map((x) => x[m].nll).filter((v) => v !== null)) };
    }
    return o;
  };
  const cut = (key, values) => Object.fromEntries(values.map((v) => [v, block(main(r).filter((x) => x[key] === v))]));
  const m = main(r);
  return {
    all: block(m), primary: primary(m), primaryCI95: bootstrap(m, (idx) => primary(idx.map((i) => m[i]))),
    perPlayer: Object.fromEntries(SYNTHETIC.map((p) => {
      const s = m.filter((x) => x.player === p.id);
      return [p.id, { ...block(s), ownMinusPopulationCI95: s.length ? bootstrap(s, (idx) => mean(idx.map((i) => s[i].own.top1 - s[i].population.top1))) : null,
        ownMinusWrong: mean(s.map((x) => x.own.top1 - x.wrong.top1)) }];
    })),
    color: cut('color', ['w', 'b']), phase: cut('phase', ['middle', 'end']),
    opening: block(r.filter((x) => x.ply < 20 && x.choice)), forcedPositions: r.filter((x) => x.forced).length, singleCandidatePositions: r.filter((x) => !x.choice).length,
  };
}

// The shipping engine without any book, same positions, 5 seeds. It has no synthetic profiles.
function existing(games, partition) {
  const original = Math.random;
  const examples = main(games.filter((g) => g.partition === partition).flatMap((g) => g.examples.map((e) => ({ ...e, choice: e.candidates.length > 1 }))));
  const perSeed = [];
  try {
    for (let s = 0; s < 5; s++) {
      Math.random = rng(SEED + s);
      perSeed.push(mean(examples.map((e) => {
        const m = chooseBotMoveTimed(new Chess(e.fen), { elo: 2700, style: 'universal', searchDepthCap: 1 }, Chess).move;
        return Number(m && m.from + m.to + (m.promotion || '') === e.chosen);
      })));
    }
  } finally { Math.random = original; }
  return { top1PerSeed: perSeed, top1: mean(perSeed), positions: examples.length, depth: 1 };
}

const counts = (games) => Object.fromEntries(['train', 'validation', 'holdout'].map((k) => {
  const s = games.filter((g) => g.partition === k);
  return [k, { games: s.length, groups: new Set(s.map((g) => g.group)).size, positions: s.reduce((n, g) => n + g.examples.length, 0) }];
}));

const mode = process.argv[2];
if (mode === 'rounds') {
  const games = await load();
  let best = null, rejected = 0;
  const log = [];
  for (const round of ROUNDS) {
    const config = { ...(best?.config || round.config), ...round.change };
    const r = rows(games, 'validation', fit(games, config));
    const value = primary(main(r));
    let accepted = !best, ci = null;
    if (best) {
      const a = main(r), b = main(best.rows);
      ci = bootstrap(a, (idx) => primary(idx.map((i) => a[i])) - primary(idx.map((i) => b[i])));
      accepted = ci[0] > 0;
    }
    log.push({ version: round.name, hypothesis: round.hypothesis, config, positions: main(r).length, before: best ? primary(main(best.rows)) : null, after: value, deltaCI95: ci, accepted });
    console.log(round.name, value.toFixed(4), accepted ? 'accepted' : 'rejected', ci);
    if (accepted) { best = { config, rows: r }; rejected = 0; } else if (++rejected === 2) break;
  }
  await writeFile(`${DIR}/rounds.json`, JSON.stringify({ protocol: PROTOCOL, data: 'synthetic', split: counts(games), rounds: log,
    frozen: best.config, validation: summary(best.rows), existingBot: existing(games, 'validation') }, null, 1) + '\n');
} else if (mode === 'holdout') {
  const out = `${DIR}/holdout.json`;
  if (await access(out).then(() => true, () => false)) throw new Error('holdout already opened: ' + out);
  const { frozen } = JSON.parse(await readFile(`${DIR}/rounds.json`, 'utf8'));
  const games = await load();
  await writeFile(out, JSON.stringify({ data: 'synthetic', frozen, result: summary(rows(games, 'holdout', fit(games, frozen))), existingBot: existing(games, 'holdout') }, null, 1) + '\n');
  console.log('holdout written');
}
