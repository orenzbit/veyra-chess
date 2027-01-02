// Small research-only board: fast opportunity detection. Cross-checked against the repo rules in tests/.
export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const N = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]], K = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
const D = [[1, 1], [-1, 1], [-1, -1], [1, -1]], O = [[1, 0], [0, 1], [-1, 0], [0, -1]];
export const sq = (s) => (s.charCodeAt(0) - 97) + 8 * (s[1] - 1);
export const name = (i) => 'abcdefgh'[i & 7] + ((i >> 3) + 1);
const on = (f, r) => f >= 0 && f < 8 && r >= 0 && r < 8;
export function fromFen(fen) {
  const [pl, turn, cr, ep, half, full] = fen.split(' '), b = Array(64).fill(null);
  pl.split('/').forEach((row, i) => { let f = 0; for (const ch of row) { if (ch >= '1' && ch <= '8') f += +ch; else { b[(7 - i) * 8 + f] = { t: ch.toLowerCase(), c: ch < 'a' ? 'w' : 'b' }; f++; } } });
  return { b, turn, cr: cr === '-' ? '' : cr, ep: ep === '-' ? -1 : sq(ep), half: +half || 0, full: +full || 1 };
}
export function toFen(s) {
  const rows = [];
  for (let r = 7; r >= 0; r--) { let row = '', e = 0; for (let f = 0; f < 8; f++) { const p = s.b[r * 8 + f]; if (!p) e++; else { row += (e || '') + (p.c === 'w' ? p.t.toUpperCase() : p.t); e = 0; } } rows.push(row + (e || '')); }
  return `${rows.join('/')} ${s.turn} ${s.cr || '-'} ${s.ep < 0 ? '-' : name(s.ep)} ${s.half} ${s.full}`;
}
export function attackers(b, t, c) {
  const out = [], f = t & 7, r = t >> 3;
  const at = (x, y, types) => { if (on(x, y)) { const p = b[y * 8 + x]; if (p && p.c === c && types.includes(p.t)) out.push(y * 8 + x); } };
  const pr = r + (c === 'w' ? -1 : 1); at(f - 1, pr, 'p'); at(f + 1, pr, 'p');
  for (const [x, y] of N) at(f + x, r + y, 'n');
  for (const [x, y] of K) at(f + x, r + y, 'k');
  for (const [dirs, types] of [[D, 'bq'], [O, 'rq']]) for (const [x, y] of dirs) {
    let a = f + x, z = r + y;
    while (on(a, z)) { const p = b[z * 8 + a]; if (p) { if (p.c === c && types.includes(p.t)) out.push(z * 8 + a); break; } a += x; z += y; }
  }
  return out;
}
export function make(s, m) {
  const b = s.b.slice(), p = b[m.from], cap = m.ep ? b[m.to + (p.c === 'w' ? -8 : 8)] : b[m.to];
  if (m.ep) b[m.to + (p.c === 'w' ? -8 : 8)] = null;
  b[m.to] = m.promo ? { t: m.promo, c: p.c } : p; b[m.from] = null;
  if (p.t === 'k' && Math.abs(m.to - m.from) === 2) { const short = m.to > m.from, rf = short ? m.from + 3 : m.from - 4, rt = short ? m.from + 1 : m.from - 1; b[rt] = b[rf]; b[rf] = null; }
  let cr = s.cr;
  for (const [i, ch] of [[4, 'KQ'], [60, 'kq'], [0, 'Q'], [7, 'K'], [56, 'q'], [63, 'k']]) if (m.from === i || m.to === i) for (const x of ch) cr = cr.replace(x, '');
  let ep = -1;
  if (p.t === 'p' && Math.abs(m.to - m.from) === 16) { for (const d of [-1, 1]) { const x = m.to + d; if ((x >> 3) === (m.to >> 3) && b[x]?.t === 'p' && b[x].c !== p.c) ep = (m.from + m.to) / 2; } }
  return { b, turn: s.turn === 'w' ? 'b' : 'w', cr, ep, half: p.t === 'p' || cap ? 0 : s.half + 1, full: s.full + (s.turn === 'b' ? 1 : 0), captured: cap };
}
const king = (b, c) => b.findIndex((p) => p && p.t === 'k' && p.c === c);
export const inCheck = (s, c = s.turn) => attackers(s.b, king(s.b, c), c === 'w' ? 'b' : 'w').length > 0;
export function legal(s) {
  const out = [], c = s.turn, o = c === 'w' ? 'b' : 'w', b = s.b;
  const add = (from, to, extra = {}) => out.push({ from, to, piece: b[from].t, cap: extra.ep ? 'p' : b[to]?.t || null, ...extra });
  for (let i = 0; i < 64; i++) {
    const p = b[i]; if (!p || p.c !== c) continue;
    const f = i & 7, r = i >> 3;
    if (p.t === 'p') {
      const d = c === 'w' ? 1 : -1, last = c === 'w' ? 7 : 0;
      const push = (to, ex) => { if ((to >> 3) === last) for (const promo of 'qrbn') add(i, to, { ...ex, promo }); else add(i, to, ex); };
      if (!b[i + 8 * d]) { push(i + 8 * d); if (r === (c === 'w' ? 1 : 6) && !b[i + 16 * d]) add(i, i + 16 * d); }
      for (const x of [-1, 1]) if (on(f + x, r + d)) { const to = (r + d) * 8 + f + x; if (b[to] && b[to].c === o) push(to); else if (to === s.ep) add(i, to, { ep: true }); }
    } else if (p.t === 'n' || p.t === 'k') {
      for (const [x, y] of p.t === 'n' ? N : K) if (on(f + x, r + y)) { const to = (r + y) * 8 + f + x; if (!b[to] || b[to].c === o) add(i, to); }
      if (p.t === 'k' && i === (c === 'w' ? 4 : 60) && !attackers(b, i, o).length) {
        const rook = (x) => b[x]?.t === 'r' && b[x].c === c;
        if (s.cr.includes(c === 'w' ? 'K' : 'k') && rook(i + 3) && !b[i + 1] && !b[i + 2] && !attackers(b, i + 1, o).length) add(i, i + 2);
        if (s.cr.includes(c === 'w' ? 'Q' : 'q') && rook(i - 4) && !b[i - 1] && !b[i - 2] && !b[i - 3] && !attackers(b, i - 1, o).length) add(i, i - 2);
      }
    } else {
      for (const [x, y] of p.t === 'b' ? D : p.t === 'r' ? O : K) { let a = f + x, z = r + y; while (on(a, z)) { const to = z * 8 + a; if (b[to]) { if (b[to].c === o) add(i, to); break; } add(i, to); a += x; z += y; } }
    }
  }
  return out.filter((m) => !inCheck(make(s, m), c));
}
// Static exchange: best material the side to move can win on square t (0 = decline).
export function see(s, t) {
  const caps = attackers(s.b, t, s.turn); if (!caps.length || !s.b[t]) return 0;
  caps.sort((x, y) => VAL[s.b[x].t] - VAL[s.b[y].t]);
  for (const from of caps) { const next = make(s, { from, to: t }); if (inCheck(next, s.turn)) continue; return Math.max(0, VAL[s.b[t].t] - see(next, t)); }
  return 0;
}
