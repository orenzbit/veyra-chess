// Why a move, in facts the board itself can prove. The "right answer" of a why-question is the strongest true
// fact; the wrong answers are facts that are false for this move. Nothing here guesses what a player thought.
import { VAL, sq, name, fromFen, attackers, make, see, inCheck, legal } from '../../veyra-research-v2/scripts/lib/board.mjs';

const other = (c) => (c === 'w' ? 'b' : 'w');
export const REASONS = [
  ['mate', 'נותן מט'],
  ['wins', 'זוכה בחומר'],
  ['sacrifice', 'מקריב כלי'],
  ['threat', 'יוצר איום לזכות בחומר'],
  ['escape', 'מציל כלי שהיה מותקף'],
  ['defend', 'מגן על כלי מותקף'],
  ['check', 'נותן שח'],
  ['castle', 'מעביר את המלך למקום בטוח'],
  ['pawnSac', 'מקריב רגלי'],
  ['kingAttack', 'מוסיף כוח להתקפה על המלך'],
  ['develop', 'מפתח כלי למשחק'],
  ['openFile', 'מציב צריח או מלכה על טור בלי רגלים שלו'],
  ['center', 'נלחם על מרכז הלוח'],
  ['opensLine', 'פותח קו לכלי אחר שלו'],
  ['space', 'מקדם רגלי ותופס שטח'],
];
const CENTER = ['d4', 'e4', 'd5', 'e5'].map(sq);
const reach = (b, from, c) => { let n = 0; for (let t = 0; t < 64; t++) if (attackers(b, t, c).includes(from)) n++; return n; };

export function facts(fen, uci) {
  const s = fromFen(fen), me = s.turn, foe = other(me);
  const m = legal(s).find((x) => name(x.from) + name(x.to) + (x.promo ?? '') === uci);
  if (!m) throw new Error('illegal ' + uci + ' ' + fen);
  const a = make(s, m), flipped = { ...s, turn: foe, ep: -1 }, again = { ...a, turn: me, ep: -1 };
  const taken = m.cap ? VAL[m.cap] : 0, risk = see(a, m.to), mate = inCheck(a) && !legal(a).length;
  const own = [...Array(64).keys()].filter((i) => s.b[i]?.c === me && s.b[i].t !== 'k' && i !== m.from);
  const foes = [...Array(64).keys()].filter((i) => a.b[i]?.c === foe && a.b[i].t !== 'k');
  const king = a.b.findIndex((p) => p?.t === 'k' && p.c === foe);
  const zone = [...Array(64).keys()].filter((i) => Math.abs((i & 7) - (king & 7)) <= 1 && Math.abs((i >> 3) - (king >> 3)) <= 1);
  const pressure = (b, squares) => squares.reduce((n, t) => n + attackers(b, t, me).length, 0);
  const rank = me === 'w' ? m.to >> 3 : 7 - (m.to >> 3);
  const was = see(flipped, m.from);
  return {
    mate,
    wins: taken - risk >= 2,
    sacrifice: !mate && risk - taken >= 2,
    threat: !mate && foes.some((i) => see(again, i) >= 2 && !(s.b[i]?.c === foe && see(s, i) >= 2)),
    escape: m.piece !== 'k' && was >= 2 && risk < was,
    defend: own.some((i) => see(flipped, i) >= 1 && see(a, i) === 0),
    check: inCheck(a) && !mate,
    castle: m.piece === 'k' && Math.abs(m.to - m.from) === 2,
    pawnSac: m.piece === 'p' && risk - taken === 1,
    kingAttack: pressure(a.b, zone) > pressure(s.b, zone),
    develop: (m.piece === 'n' || m.piece === 'b') && (m.from >> 3) === (me === 'w' ? 0 : 7),
    openFile: (m.piece === 'r' || m.piece === 'q') && (m.from & 7) !== (m.to & 7) && !a.b.some((p, i) => p?.t === 'p' && p.c === me && (i & 7) === (m.to & 7)),
    center: (m.piece === 'p' && CENTER.includes(m.to)) || pressure(a.b, CENTER) > pressure(s.b, CENTER),
    opensLine: own.some((i) => 'brq'.includes(s.b[i].t) && a.b[i]?.c === me && reach(a.b, i, me) >= reach(s.b, i, me) + 2),
    space: m.piece === 'p' && rank >= 3,
  };
}

/** A four-way question, or null when the board proves nothing about the move. */
export function whyQuestion(fen, uci, random) {
  const f = facts(fen, uci), yes = REASONS.filter(([k]) => f[k]), no = REASONS.filter(([k]) => !f[k]);
  if (!yes.length) return null;
  const pick = [yes[0]];
  const pool = [...no];
  while (pick.length < 4) pick.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
  for (let i = 3; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pick[i], pick[j]] = [pick[j], pick[i]]; }
  return { keys: pick.map(([k]) => k), answer: pick.indexOf(yes[0]), also: yes.slice(1).map(([k]) => k) };
}
