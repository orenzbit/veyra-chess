// Own retrograde solve of K+P(c-file) vs K to check the S07 example. Promotion counts as a win only if the new queen survives and it is not stalemate.
import { writeFileSync } from 'node:fs';
import { OUT } from './common.mjs';
import { fromFen, make, legal, inCheck, name } from './board.mjs';
const key = (s) => s.b.map((p, i) => (p ? p.c + p.t + i : '')).join('') + s.turn;
const all = new Map(), K = (i, j) => Math.max(Math.abs((i & 7) - (j & 7)), Math.abs((i >> 3) - (j >> 3))) <= 1;
for (let wk = 0; wk < 64; wk++) for (let bk = 0; bk < 64; bk++) for (let r = 1; r < 7; r++) for (const turn of ['w', 'b']) {
  const p = r * 8 + 2; if (wk === bk || wk === p || bk === p || K(wk, bk)) continue;
  const b = Array(64).fill(null); b[wk] = { t: 'k', c: 'w' }; b[bk] = { t: 'k', c: 'b' }; b[p] = { t: 'p', c: 'w' };
  const s = { b, turn, cr: '', ep: -1, half: 0, full: 1 };
  if (inCheck(s, turn === 'w' ? 'b' : 'w')) continue;
  all.set(key(s), s);
}
const info = new Map();
for (const [k, s] of all) {
  const ms = legal(s); const kids = []; let promoWin = false, escape = false;
  for (const m of ms) {
    const n = make(s, m);
    if (m.promo) { if (m.promo === 'q' || m.promo === 'r') { const rep = legal(n); if (!rep.some((x) => x.to === m.to) && (rep.length || inCheck(n))) promoWin = true; } continue; }
    if (s.turn === 'b' && m.cap === 'p') { escape = true; continue; }
    kids.push(key(n));
  }
  info.set(k, { kids, promoWin, escape, mate: !ms.length && inCheck(s), stale: !ms.length && !inCheck(s) });
}
const win = new Set(); let changed = true, rounds = 0;
while (changed) {
  changed = false; rounds++;
  for (const [k, s] of all) {
    if (win.has(k)) continue; const i = info.get(k);
    const w = s.turn === 'w' ? i.promoWin || i.kids.some((c) => win.has(c)) : i.mate || (!i.stale && !i.escape && i.kids.length > 0 && i.kids.every((c) => win.has(c)));
    if (w) { win.add(k); changed = true; }
  }
}
const root = fromFen('2k5/8/2K5/2P5/8/8/8/8 w - - 0 1');
const moves = legal(root).map((m) => ({ move: name(m.from) + name(m.to), result: win.has(key(make(root, m))) ? 'win' : 'draw' }));
const out = { fen: '2k5/8/2K5/2P5/8/8/8/8 w - - 0 1', positions: all.size, rounds, root: win.has(key(root)) ? 'win' : 'draw', moves };
writeFileSync(OUT + 'evidence/kpk.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out));
