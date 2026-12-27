// Board detectors for concepts. A hit means the pattern is ON THE BOARD, not that the move is good.
import { VAL, sq, name, fromFen, attackers, make, inCheck, legal } from './board.mjs';
const F = (i) => i & 7, R = (i) => i >> 3, on = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
const other = (c) => (c === 'w' ? 'b' : 'w');
const rel = (i, c) => (c === 'w' ? R(i) : 7 - R(i)); // rank index from the owner's side
const all = (b, c, t) => b.reduce((l, p, i) => (p && p.c === c && (!t || t.includes(p.t)) ? l.concat(i) : l), []);
const DIRS = { b: [[1, 1], [-1, 1], [-1, -1], [1, -1]], r: [[1, 0], [0, 1], [-1, 0], [0, -1]] }; DIRS.q = [...DIRS.b, ...DIRS.r];
export function context(fen, uci, prev) {
  const s = fromFen(fen), m = legal(s).find((x) => name(x.from) + name(x.to) + (x.promo || '') === uci);
  if (!m) return null;
  const a = make(s, m);
  return { s, m, a, me: s.turn, op: other(s.turn), prev };
}
const defended = (b, i) => attackers(b, i, b[i].c).length > 0;
const loose = (b, i) => attackers(b, i, other(b[i].c)).length > 0 && !defended(b, i);
function ray(b, from, [dx, dy]) { const out = []; let f = F(from) + dx, r = R(from) + dy; while (on(f, r) && out.length < 2) { if (b[r * 8 + f]) out.push(r * 8 + f); f += dx; r += dy; } return out; }
function lines(x) { const { a, m, me } = x, p = a.b[m.to]; if (!DIRS[p.t]) return [];
  return DIRS[p.t].map((d) => ray(a.b, m.to, d)).filter((h) => h.length === 2 && a.b[h[0]].c !== me && a.b[h[1]].c !== me).map(([f, s]) => [a.b[f], a.b[s], f, s]); }
function forkTargets(x) { const { a, m, me, op } = x, p = a.b[m.to];
  return all(a.b, op).filter((i) => attackers(a.b, i, me).includes(m.to) && (a.b[i].t === 'k' || VAL[a.b[i].t] > VAL[p.t] || (VAL[a.b[i].t] >= 3 && !defended(a.b, i)))); }
function discovered(x) { const { s, a, m, me, op } = x;
  for (const from of all(a.b, me, 'brq')) { if (from === m.to) continue;
    for (const t of all(a.b, op)) { if (!(a.b[t].t === 'k' || VAL[a.b[t].t] >= 3)) continue;
      if (attackers(a.b, t, me).includes(from) && !attackers(s.b, t, me).includes(from) && s.b[t]) return { target: t, king: a.b[t].t === 'k' }; } }
  return null; }
const checkers = (x) => { const k = all(x.a.b, x.op, 'k')[0]; return attackers(x.a.b, k, x.me); };
const isMate = (x) => inCheck(x.a) && legal(x.a).length === 0;
const passed = (b, i, c) => { const d = c === 'w' ? 1 : -1; for (const df of [-1, 0, 1]) { let r = R(i) + d; const f = F(i) + df; while (on(f, r)) { const p = b[r * 8 + f]; if (p && p.t === 'p' && p.c !== c) return false; r += d; } } return true; };
const onFile = (b, f, c) => all(b, c, 'p').filter((i) => F(i) === f);
const isolated = (b, i, c) => !onFile(b, F(i) - 1, c).length && !onFile(b, F(i) + 1, c).length;
const movedPawn = (x) => x.s.b[x.m.from].t === 'p';
const newly = (x, pred) => pred(x.a) && !pred(x.s);
const passers = (s, c) => all(s.b, c, 'p').filter((i) => passed(s.b, i, c));
const npm = (b, c) => all(b, c).reduce((n, i) => n + ('pk'.includes(b[i].t) ? 0 : VAL[b[i].t]), 0);
const kingSq = (b, c) => all(b, c, 'k')[0];
const fileOpen = (b, f) => !onFile(b, f, 'w').length && !onFile(b, f, 'b').length;
const colour = (i) => (F(i) + R(i)) % 2;
const bishops = (b, c) => all(b, c, 'b');
const pawnAttackable = (b, i, c) => { const d = c === 'w' ? 1 : -1; return [-1, 1].some((df) => { const f = F(i) + df; if (f < 0 || f > 7) return false; return onFile(b, f, other(c)).some((p) => (R(p) - R(i)) * d > 0); }); };
const moved = (x, t) => x.a.b[x.m.to].t === t;
export const DETECT = {
  check: (x) => inCheck(x.a) && !isMate(x), mate: isMate,
  doubleCheck: (x) => checkers(x).length >= 2,
  discovered: (x) => { const d = discovered(x); return !!d && !d.king; },
  discoveredCheck: (x) => !!discovered(x)?.king,
  fork: (x) => forkTargets(x).length >= 2,
  knightFork: (x) => moved(x, 'n') && forkTargets(x).length >= 2,
  pawnFork: (x) => moved(x, 'p') && forkTargets(x).length >= 2,
  pinAbsolute: (x) => lines(x).some(([f, s]) => s.t === 'k' && f.t !== 'k'),
  pinRelative: (x) => lines(x).some(([f, s, fi]) => s.t !== 'k' && f.t !== 'k' && f.t !== 'p' && VAL[s.t] > VAL[f.t] && VAL[s.t] > VAL[x.a.b[x.m.to].t] && !attackers(x.a.b, x.m.to, x.op).includes(fi)),
  skewer: (x) => lines(x).some(([f, s, , si]) => VAL[f.t] > VAL[s.t] && s.t !== 'p' && (f.t === 'k' || VAL[f.t] > VAL[x.a.b[x.m.to].t]) && (VAL[s.t] > VAL[x.a.b[x.m.to].t] || !defended(x.a.b, si))),
  battery: (x) => { const p = x.a.b[x.m.to]; if (!DIRS[p.t]) return false; return DIRS[p.t].some((d) => { const [h] = ray(x.a.b, x.m.to, d); if (h === undefined) return false; const q = x.a.b[h]; const diag = d[0] && d[1]; return q.c === x.me && (diag ? 'bq' : 'rq').includes(q.t) && (p.t === 'q' || q.t === 'q'); }); },
  hangingCapture: (x) => x.m.cap && !attackers(x.s.b, x.m.to, x.op).length,
  removeDefender: (x) => !!x.m.cap && all(x.a.b, x.op, 'nbrq').some((i) => x.s.b[i] && attackers(x.s.b, i, x.op).includes(x.m.to) && !loose(x.s.b, i) && loose(x.a.b, i)),
  intermezzo: (x) => !!x.prev && x.prev.cap && legal(x.s).some((r) => r.to === x.prev.to && r.cap) && x.m.to !== x.prev.to && inCheck(x.a),
  backRank: (x) => inCheck(x.a) && rel(kingSq(x.a.b, x.op), x.op) === 0 && checkers(x).some((c) => R(c) === R(kingSq(x.a.b, x.op))) && !legal(x.a).some((r) => r.piece === 'k' && rel(r.to, x.op) > 0),
  smothered: (x) => isMate(x) && moved(x, 'n') && (() => { const k = kingSq(x.a.b, x.op); return [-1, 0, 1].every((df) => [-1, 0, 1].every((dr) => (!df && !dr) || !on(F(k) + df, R(k) + dr) || x.a.b[(R(k) + dr) * 8 + F(k) + df]?.c === x.op)); })(),
  greekGift: (x) => moved(x, 'b') && x.m.cap === 'p' && name(x.m.to) === (x.me === 'w' ? 'h7' : 'h2') && inCheck(x.a) && name(kingSq(x.a.b, x.op))[0] === 'g',
  luft: (x) => movedPawn(x) && !x.m.cap && rel(x.m.from, x.me) === 1 && rel(kingSq(x.s.b, x.me), x.me) === 0 && F(kingSq(x.s.b, x.me)) >= 6 && F(x.m.from) >= 6,
  castleShort: (x) => x.s.b[x.m.from].t === 'k' && x.m.to - x.m.from === 2,
  castleLong: (x) => x.s.b[x.m.from].t === 'k' && x.m.from - x.m.to === 2,
  oppositeCastled: (x) => { const w = kingSq(x.a.b, 'w'), b = kingSq(x.a.b, 'b'); return x.s.b[x.m.from].t === 'k' && Math.abs(x.m.to - x.m.from) === 2 && rel(w, 'w') === 0 && rel(b, 'b') === 0 && (F(w) >= 6 && F(b) <= 2 || F(b) >= 6 && F(w) <= 2); },
  kingInCenter: (x) => { const k = kingSq(x.a.b, x.op); return x.a.full >= 10 && rel(k, x.op) === 0 && (F(k) === 3 || F(k) === 4) && (fileOpen(x.a.b, 3) || fileOpen(x.a.b, 4)) && inCheck(x.a); },
  pawnStorm: (x) => { const k = kingSq(x.a.b, x.op), mk = kingSq(x.a.b, x.me); return movedPawn(x) && Math.abs(F(k) - F(mk)) >= 4 && Math.abs(F(x.m.to) - F(k)) <= 1 && rel(x.m.to, x.me) >= 4; },
  openFile: (x) => moved(x, 'r') && F(x.m.from) !== F(x.m.to) && fileOpen(x.a.b, F(x.m.to)),
  halfOpenFile: (x) => moved(x, 'r') && F(x.m.from) !== F(x.m.to) && !onFile(x.a.b, F(x.m.to), x.me).length && onFile(x.a.b, F(x.m.to), x.op).length > 0,
  doubledRooks: (x) => moved(x, 'r') && F(x.m.from) !== F(x.m.to) && !onFile(x.a.b, F(x.m.to), x.me).length && all(x.a.b, x.me, 'r').some((r) => r !== x.m.to && F(r) === F(x.m.to) && attackers(x.a.b, r, x.me).includes(x.m.to)),
  seventhRank: (x) => moved(x, 'r') && rel(x.m.to, x.me) === 6 && rel(x.m.from, x.me) !== 6,
  longDiagonal: (x) => 'bq'.includes(x.a.b[x.m.to].t) && (F(x.m.to) === R(x.m.to) || F(x.m.to) + R(x.m.to) === 7) && !(F(x.m.from) === R(x.m.from) || F(x.m.from) + R(x.m.from) === 7),
  fianchetto: (x) => moved(x, 'b') && rel(x.m.to, x.me) === 1 && (F(x.m.to) === 1 || F(x.m.to) === 6) && x.a.full <= 15,
  bishopPair: (x) => !!x.m.cap && 'nb'.includes(x.m.cap) && bishops(x.a.b, x.me).length === 2 && bishops(x.a.b, x.op).length < 2 && bishops(x.s.b, x.op).length === 2,
  oppositeBishops: (x) => newly(x, (s) => bishops(s.b, 'w').length === 1 && bishops(s.b, 'b').length === 1 && colour(bishops(s.b, 'w')[0]) !== colour(bishops(s.b, 'b')[0])),
  badBishop: (x) => movedPawn(x) && bishops(x.a.b, x.op).length === 1 && all(x.a.b, x.op, 'p').filter((p) => F(p) >= 2 && F(p) <= 5 && colour(p) === colour(bishops(x.a.b, x.op)[0])).length >= 4,
  knightOutpost: (x) => moved(x, 'n') && rel(x.m.to, x.me) >= 3 && rel(x.m.to, x.me) <= 5 && attackers(x.a.b, x.m.to, x.me).some((i) => x.a.b[i].t === 'p') && !pawnAttackable(x.a.b, x.m.to, x.me),
  knightRim: (x) => moved(x, 'n') && (F(x.m.to) === 0 || F(x.m.to) === 7),
  simplify: (x) => !!x.m.cap && x.m.cap !== 'p' && all(x.s.b, x.me).reduce((n, i) => n + (x.s.b[i].t === 'k' ? 0 : VAL[x.s.b[i].t]), 0) - all(x.s.b, x.op).reduce((n, i) => n + (x.s.b[i].t === 'k' ? 0 : VAL[x.s.b[i].t]), 0) >= 3 && VAL[x.s.b[x.m.from].t] === VAL[x.m.cap],
  queenTrade: (x) => x.m.cap === 'q' && x.s.b[x.m.from].t === 'q',
  exchangeSac: (x) => x.s.b[x.m.from].t === 'r' && !!x.m.cap && 'nb'.includes(x.m.cap) && attackers(x.a.b, x.m.to, x.op).length > 0,
  pieceSac: (x) => 'nb'.includes(x.s.b[x.m.from].t) && x.m.cap === 'p' && attackers(x.a.b, x.m.to, x.op).length > 0,
  pawnSac: (x) => movedPawn(x) && !x.m.cap && attackers(x.a.b, x.m.to, x.op).length > 0 && !defended(x.a.b, x.m.to),
  apparentOffer: (x) => !x.m.cap && !movedPawn(x) && !defended(x.a.b, x.m.to) && attackers(x.a.b, x.m.to, x.op).length > 0,
  quiet: (x) => !x.m.cap && !x.m.promo && !inCheck(x.a) && !inCheck(x.s),
  passedPawn: (x) => movedPawn(x) && passed(x.a.b, x.m.to, x.me) && !passed(x.s.b, x.m.from, x.me),
  protectedPasser: (x) => movedPawn(x) && passed(x.a.b, x.m.to, x.me) && attackers(x.a.b, x.m.to, x.me).some((i) => x.a.b[i].t === 'p'),
  connectedPassers: (x) => newly(x, (s) => { const f = passers(s, x.me).map(F); return f.some((a) => f.includes(a + 1)); }),
  outsidePasser: (x) => movedPawn(x) && npm(x.a.b, 'w') + npm(x.a.b, 'b') <= 10 && passed(x.a.b, x.m.to, x.me) && all(x.a.b, x.op, 'p').length > 0 && all(x.a.b, x.op, 'p').concat(all(x.a.b, x.me, 'p').filter((i) => i !== x.m.to)).every((i) => Math.abs(F(i) - F(x.m.to)) >= 3),
  isolated: (x) => !!x.m.cap && newly(x, (s) => all(s.b, x.op, 'p').some((i) => isolated(s.b, i, x.op))),
  iqp: (x) => newly(x, (s) => ['w', 'b'].some((c) => onFile(s.b, 3, c).length === 1 && isolated(s.b, onFile(s.b, 3, c)[0], c))),
  hangingPawns: (x) => newly(x, (s) => ['w', 'b'].some((c) => [1, 2, 3, 4].map((f) => onFile(s.b, f, c).length).join('') === '0110')),
  doubled: (x) => !!x.m.cap && movedPawn(x) && onFile(x.a.b, F(x.m.to), x.me).length >= 2,
  backward: (x) => movedPawn(x) && all(x.a.b, x.op, 'p').some((p) => { const d = x.op === 'w' ? 1 : -1, front = p + 8 * d; if (front < 0 || front > 63 || x.a.b[front] || onFile(x.a.b, F(p), x.me).length) return false; const nb = [-1, 1].flatMap((df) => onFile(x.a.b, F(p) + df, x.op)); return nb.length > 0 && nb.every((n) => (R(n) - R(p)) * d > 0) && attackers(x.a.b, front, x.me).some((i) => x.a.b[i].t === 'p') && attackers(x.a.b, front, x.me).includes(x.m.to); }),
  majority: (x) => movedPawn(x) && npm(x.a.b, 'w') + npm(x.a.b, 'b') <= 16 && [[0, 1, 2], [5, 6, 7]].some((w) => w.includes(F(x.m.to)) && w.reduce((n, f) => n + onFile(x.a.b, f, x.me).length, 0) > w.reduce((n, f) => n + onFile(x.a.b, f, x.op).length, 0)),
  pawnChain: (x) => movedPawn(x) && !x.m.cap && (() => { const d = x.me === 'w' ? 1 : -1; const walk = (i, df) => { let n = 0, c = i; for (;;) { const f = F(c) + df, r = R(c) - d; if (!on(f, r)) return n; const p = x.a.b[r * 8 + f]; if (!p || p.t !== 'p' || p.c !== x.me) return n; n++; c = r * 8 + f; } }; return walk(x.m.to, -1) >= 2 || walk(x.m.to, 1) >= 2; })(),
  pawnBreak: (x) => movedPawn(x) && !x.m.cap && all(x.a.b, x.op, 'p').some((i) => attackers(x.a.b, i, x.me).includes(x.m.to)),
  minority: (x) => movedPawn(x) && [0, 1, 2].includes(F(x.m.to)) && rel(x.m.to, x.me) === 4 && [0, 1, 2].reduce((n, f) => n + onFile(x.a.b, f, x.me).length, 0) < [0, 1, 2].reduce((n, f) => n + onFile(x.a.b, f, x.op).length, 0),
  blockade: (x) => !movedPawn(x) && !x.m.cap && x.s.b[x.m.from].t !== 'k' && (() => { const i = x.m.to - 8 * (x.op === 'w' ? 1 : -1); return i >= 0 && i < 64 && x.a.b[i]?.t === 'p' && x.a.b[i].c === x.op && (passed(x.a.b, i, x.op) || isolated(x.a.b, i, x.op)); })(),
  promotion: (x) => !!x.m.promo, underPromotion: (x) => !!x.m.promo && x.m.promo !== 'q', enPassant: (x) => !!x.m.ep,
  kingActive: (x) => x.a.b[x.m.to].t === 'k' && npm(x.a.b, 'w') + npm(x.a.b, 'b') <= 10 && rel(x.m.to, x.me) > rel(x.m.from, x.me) && rel(x.m.to, x.me) >= 2,
  opposition: (x) => { const w = kingSq(x.a.b, 'w'), b = kingSq(x.a.b, 'b'); return moved(x, 'k') && npm(x.a.b, 'w') + npm(x.a.b, 'b') === 0 && (F(w) === F(b) && Math.abs(R(w) - R(b)) === 2 || R(w) === R(b) && Math.abs(F(w) - F(b)) === 2); },
  rookBehind: (x) => moved(x, 'r') && npm(x.a.b, 'w') <= 5 && npm(x.a.b, 'b') <= 5 && ['w', 'b'].some((c) => passers(x.a, c).some((p) => F(p) === F(x.m.to) && (R(x.m.to) - R(p)) * (c === 'w' ? 1 : -1) < 0 && F(x.m.from) !== F(p) && ray(x.a.b, x.m.to, [0, c === 'w' ? 1 : -1])[0] === p)),
  rookEnding: (x) => moved(x, 'r') && npm(x.a.b, 'w') === 5 && npm(x.a.b, 'b') === 5 && (!!x.m.cap || inCheck(x.a)),
  toPawnEnding: (x) => !!x.m.cap && x.m.cap !== 'p' && npm(x.a.b, 'w') + npm(x.a.b, 'b') === 0,
  bishopVsKnight: (x) => newly(x, (s) => { const k = (c) => all(s.b, c, 'nbrq').map((i) => s.b[i].t).join(''); return (k('w') === 'b' && k('b') === 'n') || (k('w') === 'n' && k('b') === 'b'); }),
  wrongBishop: (x) => newly(x, (s) => ['w', 'b'].some((c) => { const pc = all(s.b, c).map((i) => s.b[i].t).sort().join(''); if (pc !== 'bkp') return false; const p = all(s.b, c, 'p')[0]; if (F(p) !== 0 && F(p) !== 7) return false; const prom = (c === 'w' ? 56 : 0) + F(p); return colour(bishops(s.b, c)[0]) !== colour(prom); })),
  queenEnding: (x) => !!x.m.cap && newly(x, (s) => ['w', 'b'].every((c) => all(s.b, c, 'nbrq').map((i) => s.b[i].t).join('') === 'q')),
  earlyQueen: (x) => x.s.b[x.m.from].t === 'q' && x.a.full <= 6 && rel(x.m.from, x.me) === 0,
  connectRooks: (x) => x.a.full <= 20 && rel(x.m.from, x.me) === 0 && newly(x, (s) => { const r = all(s.b, x.me, 'r'); return r.length === 2 && r.every((i) => rel(i, x.me) === 0) && attackers(s.b, r[0], x.me).includes(r[1]); }),
};
export const detect = (key, fen, uci, prev) => { const x = context(fen, uci, prev); return x ? !!DETECT[key](x) : null; };
