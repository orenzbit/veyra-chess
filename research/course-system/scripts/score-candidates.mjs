// Adds Chessy's opinion to the network's candidates. Engine answers are cached, so each is computed once.
// Run: node scripts/score-candidates.mjs <in.jsonl> <out.jsonl> <max positions> <part> <parts>
import { readFileSync, appendFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { Chess, search, child, clamp } from '../../veyra-research-v2/scripts/lib/engine.mjs';
const [inp, out, max = '1e9', part = '0', parts = '1'] = process.argv.slice(2);
const CACHE = new URL('../work/cache/', import.meta.url).pathname;
mkdirSync(CACHE, { recursive: true });
const cache = new Map();
for (const f of readdirSync(CACHE)) for (const line of readFileSync(CACHE + f, 'utf8').split('\n')) {
  try { const [k, v] = JSON.parse(line); cache.set(k, v); } catch { /* a half-written last line */ }
}
const mine = CACHE + `part-${process.pid}.jsonl`;
const cached = async (k, make) => {
  if (!cache.has(k)) { const v = await make(); cache.set(k, v); appendFileSync(mine, JSON.stringify([k, v]) + '\n'); }
  return cache.get(k);
};
const all = readFileSync(inp, 'utf8').trim().split('\n').map(JSON.parse);
const step = Math.max(1, all.length / Number(max));
const rows = Array.from({ length: Math.min(all.length, Number(max)) }, (_, i) => all[Math.floor(i * step)]);
writeFileSync(out, '');
for (let i = Number(part); i < rows.length; i += Number(parts)) {
  const r = rows[i], white = r.fen.split(' ')[1] === 'w';
  const root = await cached(r.fen, async () => (await search(r.fen, 100000)).uci);
  const top = r.cands.slice(0, 8);
  if (!top.some((c) => c[0] === root)) top.push(r.cands.find((c) => c[0] === root));
  const list = [];
  for (const [uci, p] of top.filter(Boolean)) {
    const info = await cached(r.fen + ' ' + uci, async () => {
      const c = new Chess(r.fen);
      const m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      const s = clamp((await child(r.fen, uci, 30000)).score);
      return { s: white ? s : -s, piece: m.piece, cap: !!m.captured, check: c.isCheck() };
    });
    list.push({ uci, p, ...info, root: uci === root });
  }
  appendFileSync(out, JSON.stringify({ game: r.game, ply: r.ply, fen: r.fen, played: r.played, root, list }) + '\n');
}
