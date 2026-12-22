// Time, memory, evaluation loss and mate safety: styled gate vs the shipping engine (no book), same positions.
// Positions come from the synthetic games, so this measures software behaviour only.
import { readFile, writeFile } from 'node:fs/promises';
import { Chess, rng, uciOf } from './core.mjs';
import { rankMoves, allowsMateInOne, mateIn } from './search.mjs';
import { chooseStyledMove } from './style.mjs';
import { SEED, SYNTHETIC } from './generate.mjs';
import { chooseBotMoveTimed } from '../../dist/src/bot-engine.js';

const all = [];
for (const p of SYNTHETIC) {
  const games = JSON.parse(await readFile(`work/legends-style/${p.id}.games.json`, 'utf8'));
  all.push(...games.slice(0, 5).flatMap((g) => g.examples.filter((e) => e.ply >= 20).slice(0, 3).map((e) => ({ fen: e.fen, weights: p.weights }))));
}
const pct = (a, q) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))];
const run = (pick) => {
  const times = [], losses = [];
  let illegal = 0, missedMate = 0, intoMate = 0, allowsMate1 = 0;
  for (const { fen, weights } of all) {
    const t = performance.now();
    const uci = pick(new Chess(fen), weights);
    times.push(performance.now() - t);
    const c = new Chess(fen);
    const ranked = rankMoves(c, { depth: 2, maxNodes: 2e6 });
    const chosen = ranked.moves.find((m) => m.uci === uci);
    if (!chosen) { illegal++; continue; }
    const best = ranked.moves[0].score;
    if (mateIn(best) > 0 && chosen.score !== best) missedMate++;
    else if (mateIn(chosen.score) < 0 && mateIn(best) === null) intoMate++;
    else if (mateIn(best) === null && mateIn(chosen.score) === null) losses.push(best - chosen.score);
    if (allowsMateInOne(c, chosen.move)) allowsMate1++;
  }
  return { ms: { p50: Math.round(pct(times, 0.5)), p95: Math.round(pct(times, 0.95)), max: Math.round(Math.max(...times)) },
    lossCp: { mean: losses.reduce((a, b) => a + b, 0) / losses.length, p95: pct(losses, 0.95), n: losses.length },
    illegal, missedMate, intoMate, allowsMateInOne: allowsMate1 };
};
Math.random = rng(SEED);
const out = {
  positions: all.length, scorer: 'research depth-2 ranking (material + 3-ply capture tail)',
  styled: run((c, w) => chooseStyledMove(c, w, { depth: 2 }).uci),
  existingElo2700Depth2: run((c) => { const m = chooseBotMoveTimed(c, { elo: 2700, style: 'universal', searchDepthCap: 2 }, Chess).move; return m && uciOf(m); }),
  peakRssMB: Math.round(process.resourceUsage().maxRSS / 1024),
};
await writeFile('docs/legends-style/bench.json', JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify(out));
