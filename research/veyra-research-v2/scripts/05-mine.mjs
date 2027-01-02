// Shallow pass over every Tal move (ply>=12) of the TRAIN games only. Usage: node 05-mine.mjs <shard> <shards>
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import { apply, search, child, clamp } from './lib/engine.mjs';
import { fromFen, see, VAL } from './lib/board.mjs';
const OUT = new URL('../', import.meta.url).pathname;
const [shard, shards] = process.argv.slice(2).map(Number);
const games = JSON.parse(readFileSync(OUT + 'work/cc0-games.json', 'utf8')).filter((g) => g.dataset_split === 'train');
const file = `${OUT}work/mine-${shard}.jsonl`;
// Resumable: rows already on disk are skipped.
const done = new Set(existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { const r = JSON.parse(l); return r.game_id + ':' + r.ply; }) : []);
const NODES = 150000;
export function offerOf(fen, u) {
  const before = fromFen(fen), to = u.slice(2, 4);
  const after = fromFen(apply(fen, u).fen());
  const idx = (s) => (s.charCodeAt(0) - 97) + 8 * (s[1] - 1);
  const gained = before.b[idx(to)] ? VAL[before.b[idx(to)].t] : 0;
  let risk = 0, square = null;
  for (let i = 0; i < 64; i++) { const p = after.b[i]; if (!p || p.c !== before.turn || p.t === 'k') continue; const g = see(after, i); if (g > risk) { risk = g; square = 'abcdefgh'[i & 7] + ((i >> 3) + 1); } }
  return { net: risk - gained, square };
}
for (const [gi, g] of games.entries()) {
  if (gi % shards !== shard) continue;
  let fen = g.start_fen;
  for (let ply = 0; ply < g.uci.length; ply++) {
    const u = g.uci[ply], c = apply(fen, u), turn = fen.split(' ')[1];
    if (ply >= 12 && turn === g.tal_color && !done.has(g.game_id + ':' + (ply + 1))) {
      const sign = turn === 'w' ? 1 : -1;
      const legal = new (c.constructor)(fen).moves({ verbose: true });
      if (legal.length > 1) {
        const root = search(fen, NODES), played = child(fen, u, NODES), best = root.uci === u ? played : child(fen, root.uci, NODES);
        const m = legal.find((x) => x.from + x.to + (x.promotion || '') === u);
        const board = fromFen(fen);
        const npm = board.b.reduce((n, p) => n + (p && !'pk'.includes(p.t) ? VAL[p.t] : 0), 0);
        const mat = board.b.reduce((n, p) => n + (p && p.t !== 'k' ? (p.c === turn ? 1 : -1) * VAL[p.t] : 0), 0);
        const o = offerOf(fen, u);
        appendFileSync(file, JSON.stringify({ game_id: g.game_id, ply: ply + 1, fen, played: u, san: m.san, best: root.uci, depth: root.depth,
          e_played: clamp(sign * played.score), e_best: clamp(sign * best.score), capture: !!m.captured, check: c.isCheck(), in_check: new (c.constructor)(fen).isCheck(), npm, mat, offer_net: o.net, offer_square: o.square }) + '\n');
      }
    }
    fen = c.fen();
  }
  console.log('game', gi, g.game_id);
}
console.log('DONE');
