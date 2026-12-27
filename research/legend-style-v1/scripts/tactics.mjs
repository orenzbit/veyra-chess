// Exhaustive material + mate search on board.mjs. NOT an evaluation: it only reports material forced within a horizon.
import { VAL, sq, name, fromFen, toFen, attackers, make, inCheck, legal } from './board.mjs';
export const uci = (m) => name(m.from) + name(m.to) + (m.promo || '');
export const parseUci = (s, u) => legal(s).find((m) => uci(m) === u);
export const play = (s, ...list) => list.reduce((p, u) => { const m = parseUci(p, u); if (!m) throw new Error(`illegal ${u} in ${toFen(p)}`); return make(p, m); }, s);
export const balance = (s, c) => s.b.reduce((n, p) => n + (p && p.t !== 'k' ? (p.c === c ? 1 : -1) * VAL[p.t] : 0), 0);
const MATE = 1000;
const order = (s, ms) => ms.sort((a, b) => ((b.cap ? 10 * VAL[b.cap] - VAL[b.piece] : 0) + (b.promo ? 20 : 0)) - ((a.cap ? 10 * VAL[a.cap] - VAL[a.piece] : 0) + (a.promo ? 20 : 0)));
function quiet(s, a, b) {
  const stand = balance(s, s.turn); if (stand >= b) return stand; a = Math.max(a, stand);
  let best = stand;
  for (const m of order(s, legal(s).filter((x) => x.cap || x.promo === 'q'))) {
    const v = -quiet(make(s, m), -b, -a); if (v > best) best = v; a = Math.max(a, v); if (a >= b) break;
  }
  return best;
}
// Material (from side to move) after `depth` full-width plies, then captures only.
export function solve(s, depth, a = -2 * MATE, b = 2 * MATE, ply = 0) {
  const ms = legal(s);
  if (!ms.length) return inCheck(s) ? -MATE + ply : 0;
  if (depth <= 0) return quiet(s, a, b);
  let best = -2 * MATE;
  for (const m of order(s, ms)) {
    const v = -solve(make(s, m), depth - 1, -b, -a, ply + 1); if (v > best) best = v; a = Math.max(a, v); if (a >= b) break;
  }
  return best;
}
// Score of one move from the mover's side, `depth` further plies.
export const after = (s, u, depth) => { const m = parseUci(s, u); if (!m) throw new Error('illegal ' + u); return -solve(make(s, m), depth, -2 * MATE, 2 * MATE, 1); };
// Forced mate for the side to move within n own moves.
export function mateIn(s, n) {
  if (!n) return false;
  return order(s, legal(s)).some((m) => { const c = make(s, m), r = legal(c); if (!r.length) return inCheck(c); return n > 1 && r.every((x) => mateIn(make(c, x), n - 1)); });
}
export const mateMoves = (s, n) => legal(s).filter((m) => { const c = make(s, m), r = legal(c); if (!r.length) return inCheck(c); return n > 1 && r.every((x) => mateIn(make(c, x), n - 1)); }).map(uci);
