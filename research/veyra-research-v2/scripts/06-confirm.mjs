// Deeper pass (1M nodes) over selected candidates + engine continuation. Resumable. Usage: node 06-confirm.mjs <shard> <shards>
import { readFileSync, appendFileSync, existsSync, writeFileSync } from 'node:fs';
import { apply, search, child, clamp, Chess } from './lib/engine.mjs';
const OUT = new URL('../', import.meta.url).pathname;
const [shard, shards] = process.argv.slice(2).map(Number);
const rows = readFileSync(OUT + 'work/mine.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).sort((a, b) => (a.game_id + String(a.ply).padStart(3, '0')).localeCompare(b.game_id + String(b.ply).padStart(3, '0')));
const drop = (r) => r.e_best - r.e_played;
// Spread a category over games: at most `perGame` per game, then an even stride up to `max`.
const spread = (list, max, perGame) => { const n = {}; const l = list.filter((r) => (n[r.game_id] = (n[r.game_id] || 0) + 1) <= perGame); const s = Math.max(1, l.length / max); return Array.from({ length: Math.min(max, l.length) }, (_, i) => l[Math.floor(i * s)]); };
const picks = new Map();
const add = (cat, list) => { for (const r of list) { const k = r.game_id + ':' + r.ply; if (!picks.has(k)) picks.set(k, { ...r, cats: [] }); picks.get(k).cats.push(cat); } };
const quiet = (r) => !r.capture && !r.check && !r.in_check && r.offer_net <= 0;
add('offer', rows.filter((r) => r.offer_net >= 2 && !r.in_check));
add('mistake', rows.filter((r) => drop(r) >= 150));
add('pawn_offer', spread(rows.filter((r) => r.offer_net === 1 && !r.in_check && !r.capture && drop(r) <= 60), 60, 2));
add('quiet', spread(rows.filter((r) => quiet(r) && r.best === r.played && r.npm > 26 && Math.abs(r.e_best) < 600), 110, 2));
add('defence', spread(rows.filter((r) => r.e_best <= -80 && r.e_best > -600 && drop(r) <= 40), 60, 2));
add('endgame', spread(rows.filter((r) => r.npm <= 26 && drop(r) <= 40 && Math.abs(r.e_best) < 600), 80, 3));
add('agree_tactic', spread(rows.filter((r) => r.best === r.played && (r.check || r.capture) && r.e_best >= 150 && r.e_best < 1500), 60, 2));
const list = [...picks.values()];
if (shard === 0) writeFileSync(OUT + 'work/picks.json', JSON.stringify(list.map((r) => ({ game_id: r.game_id, ply: r.ply, cats: r.cats }))));
const file = `${OUT}work/confirm-${shard}.jsonl`;
const done = new Set(existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { const r = JSON.parse(l); return r.game_id + ':' + r.ply; }) : []);
const N = 1000000;
for (const [i, r] of list.entries()) {
  if (i % shards !== shard || done.has(r.game_id + ':' + r.ply)) continue;
  const sign = r.fen.split(' ')[1] === 'w' ? 1 : -1;
  const root = search(r.fen, N), played = child(r.fen, r.played, N), best = root.uci === r.played ? played : child(r.fen, root.uci, N);
  // Engine continuation after the move Tal played (not a proof of a forced line).
  const pv = []; let fen = apply(r.fen, r.played).fen();
  for (let k = 0; k < 5; k++) { const c = new Chess(fen); if (!c.moves().length) break; const s = search(fen, 250000); pv.push(s.uci); fen = apply(fen, s.uci).fen(); }
  appendFileSync(file, JSON.stringify({ ...r, deep: { best: root.uci, depth: root.depth, e_played: clamp(sign * played.score), e_best: clamp(sign * best.score), pv_after_played: pv } }) + '\n');
}
console.log('DONE', list.length);
