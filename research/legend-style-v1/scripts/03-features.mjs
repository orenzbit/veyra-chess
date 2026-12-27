// Features are defined here, before any result is computed. TRAINING games only (status train / separate_fast).
import { readFileSync, writeFileSync } from 'node:fs';
import { OUT, PLAYERS } from './common.mjs';
import { VAL, fromFen, toFen, legal, make, inCheck, see, attackers, sq, name } from './board.mjs';
const ledger = JSON.parse(readFileSync(OUT + 'work/ledger.json'));
export const FEATURES = {
  capture: 'יש הכאה חוקית → הוכה כלי', check: 'יש שח חוקי → ניתן שח', queen_trade: 'אפשר להכות מלכה במלכה → הוכתה',
  piece_trade: 'יש הכאה שווה (קל/צריח) → בוצעה', offer: 'המסע מאפשר ליריב לזכות ב־2+ נקודות חומר נטו (הצעת חומר)',
  sacrifice_kept: 'הצעת חומר שאחרי 4 חצאי־מסעים נשאר בה גירעון 2+', pawn_break: 'יש מסע רגלי שתוקף רגלי → בוצע',
  castle: 'הצרחה חוקית → בוצעה עכשיו', storm: 'הצרחות בצדדים הפוכים ויש קידום רגלי אל מלך היריב → בוצע',
  develop: 'עד מסע 15, יש קל בשורת הבית שאפשר לפתח → פותח', into_half: 'כלי (לא רגלי/מלך) יכול להיכנס לחצי היריב → נכנס',
  retreat: 'כלי יכול לסגת → נסוג', king_center: 'סיום: מלך יכול להתקרב למרכז → התקרב', rook_open: 'צריח יכול לעבור לטור פתוח → עבר',
};
export const phaseOf = (b, ply) => { const np = b.reduce((n, p) => n + (p && !'pk'.includes(p.t) ? VAL[p.t] : 0), 0); return np <= 26 ? 'endgame' : ply < 20 ? 'opening' : 'middlegame'; };
const material = (b, c) => b.reduce((n, p) => n + (p && p.t !== 'k' ? (p.c === c ? 1 : -1) * VAL[p.t] : 0), 0);
const kingDist = (i) => Math.max(Math.abs((i & 7) - 3.5), Math.abs((i >> 3) - 3.5));
const posKey = (s) => toFen(s).split(' ').slice(0, 4).join(' ');
const rows = ledger.filter((r) => r.status === 'train' || r.status === 'separate_fast');
const games = {};
for (const p of PLAYERS) { const parsed = JSON.parse(readFileSync(`${OUT}work/${p.id}.parsed.json`)); for (const r of rows.filter((x) => x.player === p.id)) games[r.attribution_id] = parsed[r.index]; }
// Theory = position reached in 20+ distinct training games.
const book = new Map(), done = new Set();
for (const r of rows) { if (done.has(r.game_id)) continue; done.add(r.game_id); const g = games[r.attribution_id]; let s = fromFen(g.startFen);
  for (const u of g.uci.slice(0, 40)) { s = make(s, { from: sq(u.slice(0, 2)), to: sq(u.slice(2, 4)), promo: u[4], ep: s.b[sq(u.slice(0, 2))].t === 'p' && sq(u.slice(2, 4)) === s.ep }); const k = posKey(s); book.set(k, (book.get(k) || 0) + 1); } }
const out = [], samples = {}, totals = {};
const hash = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; };
for (const r of rows) {
  const g = games[r.attribution_id], tot = totals[r.player] ||= { plies: 0, forced: 0, check: 0, recapture: 0, theory: 0, free: 0 };
  let s = fromFen(g.startFen), prev = null;
  const states = [s], moves = [];
  for (const u of g.uci) { const from = sq(u.slice(0, 2)), to = sq(u.slice(2, 4)); const m = { from, to, promo: u[4], ep: s.b[from].t === 'p' && to === s.ep }; moves.push(m); s = make(s, m); states.push(s); }
  const sides = { me: {}, opp: {} }, struct = { me: {}, opp: {} };
  for (let ply = 0; ply < moves.length; ply++) {
    const st = states[ply], m = moves[ply], c = st.turn, who = c === r.color ? 'me' : 'opp';
    const lm = legal(st), p = st.b[m.from], cap = m.ep ? 'p' : st.b[m.to]?.t;
    const recap = prev && prev.cap && lm.some((x) => x.to === prev.to && x.cap);
    prev = { to: m.to, cap };
    const theory = ply < 16 || (ply <= 40 && (book.get(posKey(st)) || 0) >= 20);
    const why = lm.length === 1 ? 'forced' : inCheck(st) ? 'check' : recap ? 'recapture' : theory ? 'theory' : 'free';
    if (who === 'me') { tot.plies++; tot[why]++; }
    // Development is counted from move 1 (it lives inside theory); everything else only on free decisions.
    const d = c === 'w' ? 1 : -1, o = c === 'w' ? 'b' : 'w', home = c === 'w' ? 0 : 7;
    const flags = {};
    if (ply < 30 && !inCheck(st)) { const dev = (x) => 'nb'.includes(x.piece) && (x.from >> 3) === home && (x.to >> 3) !== home; if (lm.some(dev)) flags.develop = dev({ piece: p.t, from: m.from, to: m.to }); }
    if (why === 'free') {
      const after = states[ply + 1];
      const gives = (x) => inCheck(make(st, x));
      if (lm.some((x) => x.cap)) flags.capture = !!cap;
      if (lm.some(gives)) flags.check = inCheck(after);
      if (lm.some((x) => x.piece === 'q' && x.cap === 'q')) flags.queen_trade = p.t === 'q' && cap === 'q';
      const eq = (x) => x.cap && 'nbr'.includes(x.piece) && VAL[x.cap] === VAL[x.piece];
      if (lm.some(eq)) flags.piece_trade = !!eq({ cap, piece: p.t });
      let best = 0; for (let t = 0; t < 64; t++) if (after.b[t]?.c === c && after.b[t].t !== 'k') { if (attackers(after.b, t, o).length) best = Math.max(best, see(after, t)); }
      const gained = (cap ? VAL[cap] : 0) + (m.promo ? VAL[m.promo] - 1 : 0);
      flags.offer = best - gained >= 2;
      flags.sacrifice_kept = flags.offer && ply + 4 < states.length && material(states[ply + 5 < states.length ? ply + 5 : ply + 4].b, c) <= material(st.b, c) - 2;
      const brk = (x) => { if (x.piece !== 'p') return false; const f = x.to & 7, rr = (x.to >> 3) + d; return [-1, 1].some((dx) => f + dx >= 0 && f + dx < 8 && rr >= 0 && rr < 8 && st.b[rr * 8 + f + dx]?.t === 'p' && st.b[rr * 8 + f + dx].c === o); };
      if (lm.some(brk)) flags.pawn_break = brk({ piece: p.t, to: m.to });
      const castle = (x) => x.piece === 'k' && Math.abs(x.to - x.from) === 2;
      if (lm.some(castle)) flags.castle = castle({ piece: p.t, from: m.from, to: m.to });
      const ks = st.b.findIndex((x) => x?.t === 'k' && x.c === c), ko = st.b.findIndex((x) => x?.t === 'k' && x.c === o);
      if (((ks & 7) >= 5 && (ko & 7) <= 2) || ((ks & 7) <= 2 && (ko & 7) >= 5)) { const storm = (x) => x.piece === 'p' && Math.abs((x.to & 7) - (ko & 7)) <= 1; if (lm.some(storm)) flags.storm = storm({ piece: p.t, to: m.to }); }
      const rel = (i) => c === 'w' ? i >> 3 : 7 - (i >> 3);
      const half = (x) => 'nbrq'.includes(x.piece) && rel(x.from) < 4 && rel(x.to) >= 4;
      if (lm.some(half)) flags.into_half = half({ piece: p.t, from: m.from, to: m.to });
      const back = (x) => 'nbrq'.includes(x.piece) && rel(x.to) < rel(x.from);
      if (lm.some(back)) flags.retreat = back({ piece: p.t, from: m.from, to: m.to });
      const phase = phaseOf(st.b, ply);
      if (phase === 'endgame') { const kc = (x) => x.piece === 'k' && kingDist(x.to) < kingDist(x.from); if (lm.some(kc)) flags.king_center = kc({ piece: p.t, from: m.from, to: m.to }); }
      const open = (x) => x.piece === 'r' && (x.to & 7) !== (x.from & 7) && ![0,1,2,3,4,5,6,7].some((k) => st.b[k * 8 + (x.to & 7)]?.t === 'p');
      if (lm.some(open)) flags.rook_open = open({ piece: p.t, from: m.from, to: m.to });
      const mat = material(st.b, c), balance = mat >= 2 ? 'ahead' : mat <= -2 ? 'behind' : 'level';
      for (const [k, v] of Object.entries(flags)) {
        for (const ctx of ['all', c === r.color ? (r.color === 'w' ? 'white' : 'black') : (r.color === 'w' ? 'white' : 'black'), phase, balance]) { const key = k + '|' + ctx, cell = sides[who][key] ||= [0, 0]; cell[0]++; cell[1] += v ? 1 : 0; }
        // Deterministic reservoir of evidence: lowest hashes, per player / feature / choice.
        if (who === 'me' && r.status === 'train' && k !== 'develop') {
          const sk = `${r.player}|${k}|${v ? 'yes' : 'no'}`, list = samples[sk] ||= [], h = hash(sk + r.game_id + ply);
          if (list.length < 40 || h < list[list.length - 1].h) { list.push({ h, game_id: r.game_id, file: r.file, index: r.index, date: r.date, event: r.event, white: r.white, black: r.black, result: r.result, color: r.color, ply: ply + 1, fen: toFen(st), move: g.uci[ply], continuation: g.uci.slice(ply + 1, ply + 7) }); list.sort((a, b) => a.h - b.h); if (list.length > 40) list.pop(); }
        }
      }
    } else if (flags.develop !== undefined) { for (const ctx of ['all', r.color === 'w' ? 'white' : 'black', 'opening']) { const cell = sides[who]['develop|' + ctx] ||= [0, 0]; cell[0]++; cell[1] += flags.develop ? 1 : 0; } }
  }
  // Per-game structures for both sides.
  for (const who of ['me', 'opp']) {
    const c = who === 'me' ? r.color : r.color === 'w' ? 'b' : 'w', at = states[Math.min(40, states.length - 1)];
    if (states.length > 40) { const files = at.b.map((p, i) => p?.t === 'p' && p.c === c ? i & 7 : -1); struct[who].iqp = +(files.includes(3) && !files.includes(2) && !files.includes(4)); struct[who].queens_off = +!at.b.some((p) => p?.t === 'q'); }
    const wk = at.b.findIndex((p) => p?.t === 'k' && p.c === 'w') & 7, bk = at.b.findIndex((p) => p?.t === 'k' && p.c === 'b') & 7;
    struct[who].opposite_castling = +((wk >= 5 && bk <= 2) || (wk <= 2 && bk >= 5));
  }
  const res = r.result === '1/2-1/2' ? 'draw' : r.result === 'unknown' ? 'unknown' : (r.result === '1-0') === (r.color === 'w') ? 'win' : 'loss';
  out.push({ player: r.player, tempo: r.status === 'train' ? 'main' : 'fast', year: +r.date.slice(0, 4) || null, color: r.color, res, me: sides.me, opp: sides.opp, struct,
    first: g.uci.slice(0, 4).join(' ') });
}
writeFileSync(OUT + 'work/features.json', JSON.stringify(out));
writeFileSync(OUT + 'work/samples.json', JSON.stringify(samples));
writeFileSync(OUT + 'evidence/decision-totals.json', JSON.stringify(totals, null, 1));
console.log(out.length, JSON.stringify(totals));
