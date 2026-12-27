// Deterministic explanations: engine lines + board facts + fixed Hebrew templates. No language model.
// Runs unchanged in Node (build) and in the browser (live). Engine and rules are injected.
import { DETECT, context } from './detect.js';
import { fromFen, attackers, VAL, name } from './board.js';

const PIECE = { p: 'הרגלי', n: 'הפרש', b: 'הרץ', r: 'הצריח', q: 'המלכה', k: 'המלך' };
const FEM = (t) => t === 'q';
const COL = { w: 'הלבן', b: 'השחור' };
// Order matters: the first match names the idea. Relative pins are left out, too noisy.
const IDEAS = [['smothered', 'מט חנוק'], ['backRank', 'שורה אחורית'], ['doubleCheck', 'שח כפול'], ['discoveredCheck', 'שח מגולה'], ['knightFork', 'מזלג פרש'], ['pawnFork', 'מזלג רגלי'], ['fork', 'מזלג'], ['skewer', 'שיפוד'], ['pinAbsolute', 'ריתוק למלך'], ['removeDefender', 'סילוק המגן'], ['discovered', 'התקפה מגולה'], ['hangingCapture', 'לקיחת כלי לא מוגן']];
const points = (n) => (n === 1 ? 'נקודת חומר אחת' : `${n} נקודות חומר`);
const balance = (fen, c) => fromFen(fen).b.reduce((s, p) => s + (p && p.t !== 'k' ? (p.c === c ? 1 : -1) * VAL[p.t] : 0), 0);
const clamp = (s) => Math.max(-2000, Math.min(2000, s));

export function makeExplainer({ Chess, search }) {
  const tick = () => new Promise((r) => setTimeout(r));
  function play(fen, u) {
    const c = new Chess(fen); const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
    if (!m) return null;
    return { u, san: m.san, from: m.from, to: m.to, piece: m.piece, captured: m.captured || null, color: m.color, before: fen, after: c.fen(), check: c.isCheck(), mate: c.isCheckmate() };
  }
  const over = (fen) => { const c = new Chess(fen); return c.isCheckmate() || c.isStalemate() || c.isInsufficientMaterial(); };
  async function line(fen, plies) {
    const out = [];
    for (let i = 0; i < plies && !over(fen); i++) { const u = search(fen).uci; if (!u) break; const m = play(fen, u); if (!m) break; out.push(m); fen = m.after; await tick(); }
    return out;
  }
  // Last ply at which material can be counted: the next move is known and is not a capture.
  function quiet(moves) {
    for (let i = moves.length - 1; i >= 0; i--) {
      const next = moves[i + 1];
      if (next ? !next.captured : moves[i].mate || (!moves[i].captured && !moves[i].check)) return i;
    }
    return -1;
  }
  function outcome(moves, start, me) {
    const q = quiet(moves), seen = moves.slice(0, q + 1), mate = moves.findIndex((m) => m.mate);
    return { q, delta: q < 0 ? 0 : balance(seen[q].after, me) - balance(start, me), lost: seen.filter((m) => m.color !== me && m.captured), mate };
  }
  function ideaOf(m) {
    const x = context(m.before, m.u); if (!x) return null;
    const hit = IDEAS.find(([k]) => DETECT[k](x)); return hit ? hit[1] : null;
  }
  async function threatOn(fen, me) {
    if (new Chess(fen).isCheck()) return null;
    const p = fen.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-';
    let flipped; try { flipped = p.join(' '); new Chess(flipped); } catch { return null; }
    const l = await line(flipped, 5); if (!l.length) return null;
    const o = outcome(l, flipped, me);
    return o.mate >= 0 || o.delta <= -2 ? l[0] : null;
  }
  function abandoned(played, me) {
    const b0 = fromFen(played.before).b, b1 = fromFen(played.after).b, o = me === 'w' ? 'b' : 'w';
    const from = (played.from.charCodeAt(0) - 97) + 8 * (played.from[1] - 1);
    return b1.map((p, i) => ({ p, i })).filter(({ p, i }) => p && p.c === me && p.t !== 'k' && name(i) !== played.to && b0[i] && attackers(b0, i, me).includes(from) && !attackers(b1, i, me).length && attackers(b1, i, o).length).map(({ p, i }) => ({ t: p.t, sq: name(i) }));
  }
  function caption(m, gains) {
    let s = `${COL[m.color]}: ${PIECE[m.piece]} ${m.san}`;
    if (m.captured) s += ` ${FEM(m.piece) ? 'לוקחת' : 'לוקח'} את ${PIECE[m.captured]} ב־${m.to}`;
    if (m.mate) s += '. מט';
    else if (m.check) s += '. שח';
    const idea = gains === m.color ? ideaOf(m) : null;
    if (idea) s += `. הרעיון: ${idea}`;
    return s + '.';
  }

  return async function explain(fen, playedUci, subject = 'שיחקת') {
    const me = fen.split(' ')[1], op = me === 'w' ? 'b' : 'w', sign = me === 'w' ? 1 : -1;
    const played = play(fen, playedUci); if (!played) throw new Error('illegal move ' + playedUci);
    const good = await line(fen, 7), best = good[0];
    const bad = [played, ...(await line(played.after, 6))];
    const value = (m) => (m.mate ? 999999 * (m.color === 'w' ? 1 : -1) : over(m.after) ? 0 : search(m.after).score);
    const drop = best.u === played.u ? 0 : sign * (clamp(value(best)) - clamp(value(played)));
    const B = outcome(bad, fen, me), G = outcome(good, fen, me), threat = await threatOn(fen, me);
    const verdict = best.u === played.u ? 'best' : drop < 80 && !(B.mate >= 0) ? 'good' : drop < 200 && !(B.mate >= 0) ? 'inaccurate' : 'mistake';
    const say = [`${subject} ${played.san}. ${{ best: 'זה המסע שהמנוע בוחר.', good: 'מסע טוב.', inaccurate: 'מסע לא מדויק.', mistake: 'טעות.' }[verdict]}`];
    let explained = true;
    if (threat && verdict !== 'best' && verdict !== 'good') {
      say.push(`עוד לפני המסע ל${op === 'w' ? 'לבן' : 'שחור'} היה איום${threat.mate ? ' מט' : ''}: ${threat.san}${threat.captured ? `, שלוקח את ${PIECE[threat.captured]} ב־${threat.to}` : ''}.`);
      if (bad[1]?.u === threat.u) say.push('המסע לא ענה על האיום.');
    }
    if (verdict === 'inaccurate' || verdict === 'mistake') {
      const diff = G.delta - B.delta, reply = bad[1];
      if (B.mate >= 0 && bad[B.mate].color === op) say.push(`בקו הזה ${COL[op]} נותן מט אחרי ${bad.slice(1, B.mate + 1).map((m) => m.san).join(' ')}.`);
      else if (G.mate >= 0 && good[G.mate].color === me) say.push(`היה כאן מט בכוח: ${good.slice(0, G.mate + 1).map((m) => m.san).join(' ')}.`);
      else if (diff >= 1 && B.q >= 0 && G.q >= 0) {
        if (B.delta < 0) {
          const lost = B.lost.filter((m) => m.captured !== 'p').map((m) => `${PIECE[m.captured]} ב־${m.to}`);
          say.push(`בקו הזה הולכות לאיבוד ${points(-B.delta)}${lost.length ? ` (נלקחים: ${lost.join(', ')})` : ''}.`.replace('הולכות לאיבוד נקודת', 'הולכת לאיבוד נקודת'));
          if (reply?.captured && reply.to === played.to) say.push(`${PIECE[played.piece]} ${FEM(played.piece) ? 'זזה' : 'זז'} ל־${played.to}, ושם ${FEM(played.piece) ? 'נלקחה' : 'נלקח'} מיד.`);
          const gone = abandoned(played, me).filter((g) => bad.some((m, i) => i > 0 && m.color === op && m.captured && m.to === g.sq));
          if (gone.length) say.push(`המסע השאיר בלי הגנה את ${gone.map((g) => `${PIECE[g.t]} ב־${g.sq}`).join(' ואת ')}.`);
          const idea = reply && ideaOf(reply); if (idea) say.push(`הרעיון בתשובה ${reply.san}: ${idea}.`);
        }
        if (G.delta > 0) say.push(`עם ${best.san} היה רווח של ${points(G.delta)}.`);
        else if (B.delta >= 0) say.push(`ההבדל בין הקווים: ${points(diff)}.`);
      } else {
        explained = false;
        say.push(`בשני הקווים שנבדקו אין הבדל בחומר. לפי המנוע המסע גרוע בערך ב־${(drop / 100).toFixed(1)} רגלים. את הסיבה הסקריפט לא יודע להגיד במילים, אז כדאי לעבור על שני הקווים בלוח.`);
      }
    }
    if (verdict !== 'best') {
      const does = []; if (best.captured) does.push(`${FEM(best.piece) ? 'לוקחת' : 'לוקח'} את ${PIECE[best.captured]} ב־${best.to}`);
      if (best.mate) does.push(`${FEM(best.piece) ? 'נותנת' : 'נותן'} מט`); else if (best.check) does.push(`${FEM(best.piece) ? 'נותנת' : 'נותן'} שח`);
      say.push(`${verdict === 'good' ? 'המנוע מעדיף' : 'עדיף'}: ${best.san}${does.length ? `. ${PIECE[best.piece]} ${does.join(' ו')}` : ''}.`);
    }
    const gainer = (o, moves) => (o.mate >= 0 ? moves[o.mate].color : o.delta > 0 ? me : o.delta < 0 ? op : null);
    const steps = (moves, o) => moves.map((m) => ({ fen: m.after, from: m.from, to: m.to, san: m.san, text: caption(m, gainer(o, moves)) }));
    return { fen, side: me, verdict, explained, drop, summary: say,
      played: { from: played.from, to: played.to, san: played.san }, best: { u: best.u, from: best.from, to: best.to, san: best.san },
      threat: threat && verdict !== 'best' && verdict !== 'good' ? { from: threat.from, to: threat.to, san: threat.san } : null,
      bad: steps(bad, B), good: steps(good, G), material: { bad: B.delta, good: G.delta } };
  };
}
