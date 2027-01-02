// Exercise gate: rank EVERY legal move, re-check the top four at 1M nodes; keep the margin to the second best. Resumable.
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { child, clamp, Chess, apply } from './lib/engine.mjs';
const OUT = new URL('../', import.meta.url).pathname;
const [shard, shards] = process.argv.slice(2).map(Number);
const rows = [0, 1].flatMap((i) => readFileSync(`${OUT}work/confirm-${i}.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)));
const games = new Map(JSON.parse(readFileSync(OUT + 'work/cc0-games.json', 'utf8')).map((g) => [g.game_id, g]));
const recapture = (r) => { const prev = games.get(r.game_id).uci[r.ply - 2]; if (!prev || !r.capture || prev.slice(2, 4) !== r.played.slice(2, 4)) return false;
  let f = games.get(r.game_id).start_fen; for (const u of games.get(r.game_id).uci.slice(0, r.ply - 2)) f = apply(f, u).fen(); return !!new Chess(f).get(prev.slice(2, 4)); };
const pool = rows.filter((r) => r.deep.best === r.played && r.best === r.played && Math.abs(r.deep.e_best) < 1500 && !recapture(r))
  .sort((a, b) => (b.cats.length - a.cats.length) || (a.game_id + a.ply).localeCompare(b.game_id + b.ply));
const per = {}; const list = pool.filter((r) => (per[r.game_id] = (per[r.game_id] || 0) + 1) <= 4).slice(0, 220);
const file = `${OUT}work/unique-${shard}.jsonl`;
const done = new Set(existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).key) : []);
for (const [i, r] of list.entries()) {
  const key = r.game_id + ':' + r.ply;
  if (i % shards !== shard || done.has(key)) continue;
  const sign = r.fen.split(' ')[1] === 'w' ? 1 : -1;
  const all = new Chess(r.fen).moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion || ''));
  const top = all.map((u) => [u, sign * child(r.fen, u, 100000).score]).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([u]) => u);
  if (!top.includes(r.played)) top.push(r.played);
  const ranked = top.map((u) => ({ uci: u, score: clamp(sign * child(r.fen, u, 1000000).score) })).sort((a, b) => b.score - a.score);
  appendFileSync(file, JSON.stringify({ key, legal: all.length, ranked }) + '\n');
}
console.log('DONE', list.length, 'pool', pool.length);
