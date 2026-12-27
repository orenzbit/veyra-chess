// Attempt to refute verdicts: re-run a deterministic sample at 4x the deep budget.
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { search, child, clamp } from './lib/engine.mjs';
const OUT = new URL('../', import.meta.url).pathname;
const P = JSON.parse(readFileSync(OUT + 'players/tal/positions.json', 'utf8'));
const pick = (l, n) => Array.from({ length: Math.min(n, l.length) }, (_, i) => l[Math.floor((i * l.length) / Math.min(n, l.length))]);
const sample = [...pick(P.filter((p) => p.validation_status === 'ENGINE_AGREES'), 30), ...pick(P.filter((p) => p.validation_status === 'ENGINE_DISPUTES'), 15), ...pick(P.filter((p) => p.verified_solutions.length), 15)];
const [shard, shards] = process.argv.slice(2).map(Number);
const file = `${OUT}work/stress-${shard}.jsonl`;
const done = new Set(existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).position_id) : []);
for (const [i, p] of sample.entries()) {
  if (i % shards !== shard || done.has(p.position_id)) continue;
  const sign = p.side_to_move === 'white' ? 1 : -1, N = 4000000;
  const root = search(p.fen, N), played = child(p.fen, p.played_move_uci, N), best = root.uci === p.played_move_uci ? played : child(p.fen, root.uci, N);
  const drop = clamp(sign * best.score) - clamp(sign * played.score);
  appendFileSync(file, JSON.stringify({ position_id: p.position_id, verdict: p.validation_status, had_solution: p.verified_solutions.length > 0, drop_4M: drop, best_4M: root.uci, solution_still_best: p.verified_solutions.length ? p.verified_solutions.some((s) => s.uci === root.uci) : null,
    verdict_holds: p.validation_status === 'ENGINE_AGREES' ? drop <= 60 : p.validation_status === 'ENGINE_DISPUTES' ? drop >= 150 : null }) + '\n');
}
