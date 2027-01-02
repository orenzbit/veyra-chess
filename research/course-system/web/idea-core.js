// "What is the idea?" lessons. The network proposes the player's move, the classical engine has to agree
// it is sound, and a lesson exists only when board facts explain why. Runs in Node and in the browser.
import { DETECT, context } from './detect.js';
import { fromFen, VAL } from './board.js';

export const RULES = { fromPly: 10, minP: 0.3, maxCost: 50, mistake: 150, maxMine: 4, perGame: 2 };
export const PIECE = { p: 'הרגלי', n: 'הפרש', b: 'הרץ', r: 'הצריח', q: 'המלכה', k: 'המלך' };
const IDEAS = [['smothered', 'מט חנוק'], ['backRank', 'שורה אחורית'], ['doubleCheck', 'שח כפול'], ['discoveredCheck', 'שח מגולה'], ['knightFork', 'מזלג פרש'], ['pawnFork', 'מזלג רגלי'], ['fork', 'מזלג'], ['skewer', 'שיפוד'], ['pinAbsolute', 'ריתוק למלך'], ['removeDefender', 'סילוק המגן'], ['discovered', 'התקפה מגולה'], ['hangingCapture', 'לקיחת כלי לא מוגן']];
export const posKey = (fen) => fen.split(' ').slice(0, 4).join(' ');
const clamp = (s) => Math.max(-2000, Math.min(2000, s));
const balance = (fen, c) => fromFen(fen).b.reduce((s, p) => s + (p && p.t !== 'k' ? (p.c === c ? 1 : -1) * VAL[p.t] : 0), 0);

export function makeIdeas({ Chess, net, search, scanNodes = 60000, deepNodes = 300000 }) {
  const tick = () => new Promise((r) => setTimeout(r));
  function play(fen, u) {
    const c = new Chess(fen); let m;
    try { m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } catch { return null; }
    if (!m) return null;
    return { u, san: m.san, from: m.from, to: m.to, piece: m.piece, captured: m.captured || null, color: m.color, before: fen, after: c.fen(), check: c.isCheck(), mate: c.isCheckmate() };
  }
  const over = (fen) => { const c = new Chess(fen); return c.isCheckmate() || c.isStalemate() || c.isInsufficientMaterial(); };
  // Always from White's side.
  function value(fen, nodes) {
    const c = new Chess(fen);
    if (c.isCheckmate()) return fen.split(' ')[1] === 'w' ? -999999 : 999999;
    if (c.isStalemate() || c.isInsufficientMaterial()) return 0;
    return search(fen, nodes).score;
  }
  async function engineLine(fen, plies) {
    const out = [];
    for (let i = 0; i < plies && !over(fen); i++) { const u = search(fen, deepNodes).uci; const m = u && play(fen, u); if (!m) break; out.push(m); fen = m.after; await tick(); }
    return out;
  }
  // How much worse `u` is than the engine's own choice, in centipawns, for the side to move.
  function judge(fen, nodes) {
    const sign = fen.split(' ')[1] === 'w' ? 1 : -1, best = search(fen, nodes).uci, top = clamp(value(play(fen, best).after, nodes));
    return { best, cost: (u) => (u === best ? 0 : sign * (top - clamp(value(play(fen, u).after, nodes)))) };
  }
  // Material counted only where the next move is known not to be a capture.
  function outcome(moves, start, me) {
    let q = -1;
    for (let i = moves.length - 1; i >= 0; i--) { const n = moves[i + 1]; if (n ? !n.captured : moves[i].mate || (!moves[i].captured && !moves[i].check)) { q = i; break; } }
    const mate = moves.findIndex((m) => m.mate);
    return { q, delta: q < 0 ? 0 : balance(moves[q].after, me) - balance(start, me), seen: moves.slice(0, q + 1), mate };
  }
  // What the side that is NOT to move would do if it were its turn again.
  async function threat(fen) {
    if (new Chess(fen).isCheck()) return null;
    const p = fen.split(' '); const them = p[1] === 'w' ? 'b' : 'w'; p[1] = them; p[3] = '-';
    const flipped = p.join(' '); try { new Chess(flipped); } catch { return null; }
    const line = await engineLine(flipped, 5); if (!line.length) return null;
    const o = outcome(line, flipped, them);
    const mate = o.mate >= 0 && line[o.mate].color === them;
    return mate || o.delta >= 2 ? { ...line[0], isMate: mate } : null;
  }
  const motif = (m) => { const x = context(m.before, m.u); return x ? IDEAS.find(([k]) => DETECT[k](x))?.[1] ?? null : null; };
  const taken = (list, me) => list.filter((m) => m.color === me && m.captured && m.captured !== 'p').map((m) => `${PIECE[m.captured]} ב־${m.to}`);
  const points = (n) => (n === 1 ? 'רגלי' : `${n} נקודות חומר`);
  const ahead = (n) => (n === 1 ? 'ברגלי' : `ב־${n} נקודות חומר`);

  // A short reason that the board itself supports, or null.
  async function reason(fen, line) {
    const me = fen.split(' ')[1], first = line[0];
    const full = [...line, ...(await engineLine(line.at(-1).after, 5))];
    const o = outcome(full, fen, me);
    const idea = line.filter((m) => m.color === me).map(motif).find(Boolean);
    const tag = idea ? `${idea}. ` : '';
    if (o.mate >= 0 && full[o.mate].color === me) return { kind: 'mate', text: `${tag}השורה מסתיימת במט.` };
    if (o.delta >= 1 && o.q >= 0) {
      const got = taken(o.seen, me).slice(0, 2);
      return { kind: 'material', text: `${tag}בסוף אתה ${ahead(o.delta)} למעלה${got.length ? ` (נלקח ${got.join(', ')})` : ''}.` };
    }
    const mine = await threat(first.after);
    if (mine && (mine.from === first.to || !play(fen, mine.u))) {
      return { kind: 'threat', text: `המסע מאיים ${mine.san}${mine.isMate ? ', בדרך למט' : ', בדרך לרווח חומר'}.` };
    }
    const theirs = await threat(fen);
    if (theirs) {
      const still = play(first.after, theirs.u), sign = me === 'w' ? 1 : -1;
      if (!still || sign * (clamp(value(still.after, deepNodes)) - clamp(value(first.after, deepNodes))) >= 150) {
        const target = theirs.to === first.from && theirs.captured;
        return { kind: 'defence', text: target ? `${PIECE[theirs.captured]} שלך ב־${theirs.to} תחת איום (${theirs.san}), והמסע מציל.` : `היריב איים ${theirs.isMate ? 'מט' : theirs.san}, והמסע עוצר את זה.` };
      }
    }
    return null;
  }

  // Why a move the learner tried is worse than the lesson move.
  async function counter(fen, u, right) {
    const me = fen.split(' ')[1], sign = me === 'w' ? 1 : -1, m = play(fen, u);
    if (m.mate) return { kind: 'mate-for-you', move: m };
    const cost = sign * (clamp(value(play(fen, right).after, deepNodes)) - clamp(value(m.after, deepNodes)));
    if (cost < 100) return { kind: 'fine', move: m, text: 'גם זה לא רע. אבל לפי הרשת, טל כנראה היה בוחר אחרת.' };
    const rest = await engineLine(m.after, 5), full = [m, ...rest], o = outcome(full, fen, me), reply = rest[0];
    let text = 'המנוע מעדיף אחרת. אין לי הסבר מבוסס למה.';
    if (o.mate >= 0 && full[o.mate].color !== me) text = `אחרי ${reply.san} מגיע מט נגדך.`;
    else if (o.delta <= -1) { const lost = o.seen.find((x) => x.color !== me && x.captured && x.captured !== 'p'); text = `אחרי ${reply.san} אתה מפסיד ${lost ? `את ${PIECE[lost.captured]} ב־${lost.to}` : points(-o.delta)}.`; }
    else if (o.delta <= 0 && o.q >= 0) { const gain = outcome([play(fen, right), ...(await engineLine(play(fen, right).after, 5))], fen, me).delta; if (gain >= 1) text = 'המסע מחמיץ רווח חומר.'; }
    return { kind: 'worse', move: m, reply, text };
  }

  // One position of the learner's game -> a lesson, or null.
  async function lesson(plies, k) {
    const { fen, uci } = plies[k];
    if (new Chess(fen).moves().length < 2) return null;
    const last = plies[k - 1]?.uci.slice(2, 4), own = plies[k - 2]?.uci.slice(2, 4);
    const top = net.predict(fen, last, own)[0];
    if (!top || top.p < RULES.minP || top.uci === uci || !play(fen, top.uci)) return null;
    const scan = judge(fen, scanNodes);
    if (scan.cost(top.uci) > RULES.maxCost) return null;
    const lost = scan.cost(uci);
    await tick();
    if (judge(fen, deepNodes).cost(top.uci) > RULES.maxCost) return null;
    const line = [play(fen, top.uci)];
    for (let mine = 1; mine < RULES.maxMine; mine++) {
      const at = line.at(-1); if (over(at.after)) break;
      const reply = play(at.after, search(at.after, deepNodes).uci); if (!reply || over(reply.after)) break;
      const next = net.predict(reply.after, reply.to, at.to)[0];
      if (!next || next.p < RULES.minP || judge(reply.after, deepNodes).cost(next.uci) > RULES.maxCost) break;
      const m = play(reply.after, next.uci);
      // Stop once the point has been made: a quiet follow-up adds nothing to guess.
      if (!m.captured && !m.check && !motif(m)) break;
      line.push(reply, m);
      await tick();
    }
    const why = await reason(fen, line);
    if (!why) return null;
    const yours = lost >= RULES.mistake ? await counter(fen, uci, top.uci) : null;
    return {
      key: posKey(fen), fen, side: fen.split(' ')[1], kind: lost >= RULES.mistake ? 'mistake' : 'different', moves: (line.length + 1) / 2, confidence: top.p,
      line: line.map(({ u, san, from, to, captured, check, mate }) => ({ u, san, from, to, note: mate ? 'מט.' : captured ? `לוקח את ${PIECE[captured]}${check ? ' עם שח' : ''}.` : check ? 'שח.' : '' })),
      why: why.text, whyKind: why.kind,
      played: { u: uci, san: plies[k].san, note: yours && yours.kind === 'worse' ? yours.text : '' },
    };
  }

  // Lessons from one game for one side. `seen` holds positions already used, so nothing repeats.
  async function fromGame(plies, side, seen) {
    const found = [];
    for (let k = RULES.fromPly; k < plies.length && found.length < RULES.perGame; k++) {
      if (plies[k].side !== side || seen.has(posKey(plies[k].fen))) continue;
      const l = await lesson(plies, k);
      if (l) { found.push(l); seen.add(l.key); k += 6; }
      await tick();
    }
    return found;
  }
  return { fromGame, lesson, counter, reason, play };
}
