// Stress test showed "disputes" hold only about half the time at 4x budget, so EVERY dispute and EVERY solution is re-run at 4M.
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { search, child, clamp } from './lib/engine.mjs';
const OUT = new URL('../', import.meta.url).pathname;
const [shard, shards] = process.argv.slice(2).map(Number);
const P = JSON.parse(readFileSync(OUT + 'players/tal/positions.json', 'utf8')).filter((p) => p.validation_status === 'ENGINE_DISPUTES' || p.verified_solutions.length);
const file = `${OUT}work/recheck-${shard}.jsonl`;
const done = new Set(existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).position_id) : []);
for (const [i, p] of P.entries()) {
  if (i % shards !== shard || done.has(p.position_id)) continue;
  const sign = p.side_to_move === 'white' ? 1 : -1, N = 4000000;
  const root = search(p.fen, N), played = child(p.fen, p.played_move_uci, N), best = root.uci === p.played_move_uci ? played : child(p.fen, root.uci, N);
  appendFileSync(file, JSON.stringify({ position_id: p.position_id, best: root.uci, drop: clamp(sign * best.score) - clamp(sign * played.score) }) + '\n');
}
