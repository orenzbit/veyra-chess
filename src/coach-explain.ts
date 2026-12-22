// The coach's "why?" (COACH_EXPLAIN_ENABLED): a short Hebrew explanation of why the engine's best move is best,
// and the next moves of the engine's line (its principal variation) as steps for the board.
// Every sentence is a template filled from facts computed here on the board (captures, checks, attacked and
// defended pieces, lines opened, material along the line) or reported by the engine (its line, its mate score).
// Nothing is guessed: a template only fires when its fact is true on the board.

import { winningKnightFork } from './review-metrics.ts';

type Piece = { type: string; color: 'w' | 'b' };
type Board = Map<string, Piece>;
type ChessLike = {
  board: () => ({ square: string; type: string; color: 'w' | 'b' } | null)[][];
  move: (m: { from: string; to: string; promotion?: string }) => any;
  moves: (o?: any) => any[];
  fen: () => string;
  turn: () => 'w' | 'b';
  isCheckmate: () => boolean;
  inCheck: () => boolean;
};
type ChessCtor = new (fen?: string) => ChessLike;

export type CoachReason = { key: string; text: string };
export type CoachStep = { uci: string; san: string; from: string; to: string; color: 'w' | 'b'; captured: string | null; capturedSquare: string | null; fenBefore: string; fenAfter: string };
export type CoachExplanation = { fen: string; bestSan: string; mover: 'w' | 'b'; reasons: CoachReason[]; steps: CoachStep[] };

export const COACH_MAX_STEPS = 5;
export const COACH_MIN_STEPS = 3;
const VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const NAME: Record<string, string> = { p: 'רגלי', n: 'פרש', b: 'רץ', r: 'צריח', q: 'מלכה', k: 'מלך' };
const SIDE = { w: 'לבן', b: 'שחור' };
const FILES = 'abcdefgh';

function sq(f: number, r: number) { return FILES[f] + (r + 1); }
function fr(s: string): [number, number] { return [FILES.indexOf(s[0]), Number(s[1]) - 1]; }
function the(p: Piece | string) { return 'ה' + NAME[typeof p === 'string' ? p : p.type]; }
// Hebrew verbs agree with the piece: the queen is feminine, every other piece masculine.
function g(p: Piece | string, masc: string, fem: string) { return (typeof p === 'string' ? p : p.type) === 'q' ? fem : masc; }

export function readBoard(c: ChessLike): Board {
  const b: Board = new Map();
  for (const row of c.board()) for (const cell of row) if (cell) b.set(cell.square, { type: cell.type, color: cell.color });
  return b;
}

// Squares the piece on `from` attacks (not moves to): pawns attack diagonally, sliders stop at the first piece.
export function attacksFrom(b: Board, from: string): string[] {
  const p = b.get(from); if (!p) return [];
  const [f, r] = fr(from); const out: string[] = [];
  const add = (df: number, dr: number) => { const nf = f + df, nr = r + dr; if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) out.push(sq(nf, nr)); };
  const ray = (df: number, dr: number) => { let nf = f + df, nr = r + dr; while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) { const s = sq(nf, nr); out.push(s); if (b.has(s)) break; nf += df; nr += dr; } };
  if (p.type === 'p') { const d = p.color === 'w' ? 1 : -1; add(-1, d); add(1, d); }
  else if (p.type === 'n') for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) add(df, dr);
  else if (p.type === 'k') for (let df = -1; df <= 1; df++) for (let dr = -1; dr <= 1; dr++) { if (df || dr) add(df, dr); }
  else {
    if (p.type === 'b' || p.type === 'q') for (const [df, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) ray(df, dr);
    if (p.type === 'r' || p.type === 'q') for (const [df, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) ray(df, dr);
  }
  return out;
}

export function attackersOf(b: Board, target: string, color: 'w' | 'b'): string[] {
  const out: string[] = [];
  for (const [s, p] of b) if (p.color === color && attacksFrom(b, s).includes(target)) out.push(s);
  return out;
}

// A piece is in danger when the other side attacks it and either nobody defends it or a cheaper piece attacks it.
function inDanger(b: Board, s: string): boolean {
  const p = b.get(s); if (!p || p.type === 'k') return false;
  const enemy = p.color === 'w' ? 'b' : 'w';
  const attackers = attackersOf(b, s, enemy); if (!attackers.length) return false;
  if (!attackersOf(b, s, p.color).length) return true;
  return attackers.some(a => VALUE[b.get(a)!.type] < VALUE[p.type]);
}


function uciMove(uci: string) { return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined }; }

function points(n: number) { return n === 1 ? 'נקודה אחת' : `${n} נקודות`; }

// The other side's mate-in-one threats in this position, as if it were their turn (a null move). Empty when
// the side to move is in check (the null move would be illegal) or nothing mates.
function mateThreats(Chess: ChessCtor, fen: string): string[] {
  const parts = fen.split(' ');
  const probe = new Chess(fen); if (probe.inCheck()) return [];
  parts[1] = parts[1] === 'w' ? 'b' : 'w'; parts[3] = '-';
  let c: ChessLike; try { c = new Chess(parts.join(' ')); } catch { return []; }
  const out: string[] = [];
  for (const m of c.moves({ verbose: true })) {
    const t = new Chess(c.fen()); const mv = t.move({ from: m.from, to: m.to, promotion: m.promotion || undefined });
    if (mv && t.isCheckmate()) out.push(mv.san);
  }
  return out;
}

// The engine line from `fen` as board steps; stops at the first move that is not legal (it never should be).
export function lineSteps(Chess: ChessCtor, fen: string, pvUci: string[], max = COACH_MAX_STEPS): CoachStep[] {
  const c = new Chess(fen); const steps: CoachStep[] = [];
  for (const uci of pvUci.slice(0, max)) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) break;
    const before = c.fen(); const color = c.turn();
    let mv: any = null; try { mv = c.move(uciMove(uci)); } catch { mv = null; }
    if (!mv) break;
    const capturedSquare = mv.captured ? ((mv.flags || '').includes('e') ? mv.to[0] + mv.from[1] : mv.to) : null;
    steps.push({ uci, san: mv.san, from: mv.from, to: mv.to, color, captured: mv.captured || null, capturedSquare, fenBefore: before, fenAfter: c.fen() });
  }
  return steps;
}

export function coachMoveLabel(step: CoachStep) {
  const number = step.fenBefore.split(' ')[5];
  return `${number}${step.color === 'w' ? '.' : '…'} ${step.san}`;
}

export function capturedPieceDescription(step: CoachStep) {
  return step.captured ? `${the(step.captured)} ב-${step.capturedSquare}` : '';
}

// A tempting recapture and the engine defence are separate branches.
function mateOnAcceptance(Chess: ChessCtor, step: CoachStep, reply?: CoachStep) {
  const position = new Chess(step.fenAfter);
  const offered = readBoard(position).get(step.to);
  if (!offered) return '';
  for (const take of position.moves({ verbose: true })) {
    if (take.to !== step.to || !take.captured) continue;
    const mate = new Chess(take.after).moves({ verbose: true }).find(m => m.san.endsWith('#'));
    if (!mate) continue;
    const action = step.captured
      ? `${coachMoveLabel(step)} לוכד את ${capturedPieceDescription(step)} ומציע את ${the(offered)} להקרבה.`
      : `${coachMoveLabel(step)} מציע את ${the(offered)} להקרבה.`;
    const parts = [action, `אם ${SIDE[take.color]} מקבל את ההקרבה עם ${take.san}, אז ${mate.san} נותן מט מיד.`];
    if (reply) {
      const board = readBoard(new Chess(reply.fenAfter));
      const attacker = board.get(mate.from);
      const blocks = attacker && ['b','q','r'].includes(attacker.type) &&
        attacksFrom(board, mate.from).includes(reply.to) &&
        !attacksFrom(board, mate.from).includes(mate.to) &&
        attacksFrom(new Map([...board].filter(([s]) => s !== reply.to)), mate.from).includes(mate.to);
      if (blocks) parts.push(`המנוע מציע ${coachMoveLabel(reply)} כדי לחסום את הדרך של ${the(attacker)} מ-${mate.from} ל-${mate.to}.`);
      else parts.push(`המנוע מציע ${coachMoveLabel(reply)}.`);
    }
    return parts.join(' ');
  }
  return '';
}

function tacticalIdea(Chess: ChessCtor, step: CoachStep) {
  const position = new Chess(step.fenAfter);
  const piece = readBoard(position).get(step.to);
  if (!piece) return '';
  const fork = winningKnightFork(Chess, position, step.to, VALUE[step.captured] || 0);
  if (fork) return `אחרי ${step.san} אפשר לשחק ${fork.check}. הפרש נותן שח ותוקף גם את ${the(fork.target)} ב-${step.to}. למשל ${fork.example}.`;
  if (piece.type === 'k') return '';
  for (const capture of position.moves({ verbose: true })) {
    if (capture.to !== step.to || !capture.captured || !['q', 'r'].includes(capture.piece)) continue;
    const trap = winningKnightFork(Chess, new Chess(capture.after), capture.to, VALUE[piece.type]);
    if (trap) return `${step.san} מציב מלכודת. אם ${capture.san}, אז ${trap.check} הוא מזלג על המלך ועל ${the(trap.target)}. למשל ${trap.example}.`;
  }
  return '';
}

// Describe the moved piece's concrete effect, including quiet moves.
function moveEffect(Chess: ChessCtor, step: CoachStep) {
  if (step.san.endsWith('#')) return `${SIDE[step.color]} נותן מט`;
  const board = readBoard(new Chess(step.fenAfter));
  const piece = board.get(step.to);
  if (!piece) return '';
  const squares = attacksFrom(board, step.to);
  const enemy = squares.filter(s => board.has(s) && board.get(s).color !== piece.color);
  const target = enemy.filter(s => !['p', 'k'].includes(board.get(s).type))
    .sort((a, b) => VALUE[board.get(b).type] - VALUE[board.get(a).type])[0];
  const label = the(piece);
  if (target) {
    const check = enemy.some(s => board.get(s).type === 'k');
    const action = check ? `${g(piece, 'נותן', 'נותנת')} שח ובמקביל ` : '';
    return `${label} ${action}${g(piece, 'תוקף', 'תוקפת')} את ${the(board.get(target))} ב-${target}`;
  }
  if (step.san.endsWith('+')) return `${SIDE[step.color]} נותן שח`;
  const support = squares.find(s => board.get(s)?.color === piece.color && ['n','b','r','q'].includes(board.get(s).type));
  if (support && piece.type === 'p') return `הרגלי מגן על ${the(board.get(support))} ב-${support}`;
  const pawn = enemy.find(s => board.get(s).type === 'p');
  if (pawn) return `${label} ${g(piece, 'תוקף', 'תוקפת')} את הרגלי ב-${pawn}`;
  const before = readBoard(new Chess(step.fenBefore));
  if (inDanger(before, step.from) && !inDanger(board, step.to)) return `${label} ${g(piece, 'יוצא', 'יוצאת')} מהאיום ב-${step.from}`;
  return '';
}

function doubledRecapture(Chess: ChessCtor, played: CoachStep) {
  if (!played.captured) return '';
  const after = new Chess(played.fenAfter);
  for (const move of after.moves({ verbose: true, piece: 'p' })) {
    if (move.piece !== 'p' || move.to !== played.to || !move.captured || move.promotion) continue;
    const other = [...readBoard(new Chess(move.after))].find(([s, p]) =>
      p.type === 'p' && p.color === move.color && s !== move.to && s[0] === move.to[0]);
    if (other) return `אם ${SIDE[move.color]} לוקח בחזרה עם ${move.san}, נשארים לו רגלים כפולים ב-${other[0]} וב-${move.to}.`;
  }
  return '';
}

export function reviewMoveExplanation(Chess: ChessCtor, fen: string, playedUci: string, result?: {
  classification?: string; explanation?: string; afterBestUci?: string | null; bestUci?: string | null;
}) {
  const [played, reply] = lineSteps(Chess, fen, result?.afterBestUci ? [playedUci, result.afterBestUci] : [playedUci]);
  if (!played) return 'אין די מידע כדי להסביר את המסע הזה.';
  const label = coachMoveLabel(played);
  if (played.san.endsWith('#')) return `${label} נותן מט.`;
  if (result?.classification === 'brilliant') {
    const trap = mateOnAcceptance(Chess, played, reply);
    if (trap) return trap;
  }
  const idea = tacticalIdea(Chess, played);
  const parts: string[] = [];
  if (idea) parts.push(idea);
  else {
    if (played.captured) parts.push(`במסע ${label} ${SIDE[played.color]} לוכד את ${capturedPieceDescription(played)}.`);
    const effect = moveEffect(Chess, played);
    if (effect) parts.push(played.captured ? effect + '.' : `אחרי ${label} ${effect}.`);
    if (!parts.length) parts.push(`${SIDE[played.color]} שיחק ${label} מ-${played.from} ל-${played.to}.`);
    if (played.captured) parts.push(doubledRecapture(Chess, played));
  }
  if (result?.classification === 'book' && result.explanation) parts.push(result.explanation);
  if (reply) {
    const effect = moveEffect(Chess, reply);
    const capture = reply.captured ? ` שלוכד את ${capturedPieceDescription(reply)}` : '';
    parts.push(`המנוע מציע ${coachMoveLabel(reply)}${capture}${effect ? `, וכך ${effect}` : ''}.`);
  } else if (!result) parts.push('אין נתוני מנוע למסע הזה.');
  if (result?.bestUci && result.bestUci !== playedUci && ['mistake', 'inaccuracy', 'miss', 'blunder', 'brilliant'].includes(result.classification)) {
    const [alternative] = lineSteps(Chess, fen, [result.bestUci]);
    if (alternative) {
      const target=reply?.capturedSquare;
      const board=readBoard(new Chess(alternative.fenAfter));
      const supported=target && board.get(target)?.color===played.color && attacksFrom(board,alternative.to).includes(target);
      const effect = supported ? `הכלי ב-${alternative.to} מגן על ${the(board.get(target))} ב-${target}` : moveEffect(Chess, alternative);
      parts.push(`במקום ${played.san} המנוע מעדיף ${alternative.san}${effect ? `, כי ${effect}` : ''}.`);
    }
  }
  return parts.filter(Boolean).join(' ');
}

// The engine's line from `fen`, at least COACH_MIN_STEPS moves when the game goes on that long. A line the engine
// cut short (it can stop at a transposition) is continued with the engine's best line from where it stopped.
// `ask` sends one request to the engine worker ({ type: 'pv', fen, plies }) and resolves to { pv, score, depth }.
export async function engineLine(Chess: ChessCtor, fen: string, ask: (req: { type: 'pv'; fen: string; plies: number }) => Promise<{ pv: string[] }>) {
  const pv: string[] = [];
  for (let round = 0; round < COACH_MAX_STEPS && pv.length < COACH_MIN_STEPS; round++) {
    const steps = lineSteps(Chess, fen, pv, pv.length);
    const at = steps.length ? steps[steps.length - 1].fenAfter : fen;
    if (steps.length !== pv.length || new Chess(at).moves().length === 0) break;
    const r = await ask({ type: 'pv', fen: at, plies: COACH_MAX_STEPS - pv.length });
    const more = (r?.pv || []).slice(0, COACH_MAX_STEPS - pv.length);
    if (!more.length || lineSteps(Chess, at, more, more.length).length !== more.length) break;
    pv.push(...more);
  }
  return pv;
}

export function explainBestMove(Chess: ChessCtor, fen: string, pvUci: string[], max = COACH_MAX_STEPS): CoachExplanation | null {
  const steps = lineSteps(Chess, fen, pvUci, max);
  if (!steps.length) return null;
  const best = steps[0]; const me = best.color; const them = me === 'w' ? 'b' : 'w';
  const c0 = new Chess(fen); const before = readBoard(c0);
  const mover = before.get(best.from)!;
  const c1 = new Chess(fen); const mv = c1.move(uciMove(best.uci)); const after = readBoard(c1);
  const moved = after.get(best.to)!;
  const reasons: CoachReason[] = [];
  const say = (key: string, text: string) => { if (!reasons.some(r => r.key === key)) reasons.push({ key, text }); };

  if (c1.isCheckmate()) say('mate', `${best.san} הוא מט: למלך ה${me === 'w' ? 'שחור' : 'לבן'} אין לאן לברוח.`);

  // 1. Material: what it takes, and whether it can be taken back.
  const captured = best.captured;
  if (captured) {
    const recapture = c1.moves({ verbose: true }).some((m: any) => m.to === best.to);
    const capturedSq = best.capturedSquare;
    if (!recapture) say('capture_free', `לוקח את ${the(captured)} ב-${capturedSq} בחינם: ל${SIDE[them]} אין איך לקחת בחזרה.`);
    else if (VALUE[captured] > VALUE[mover.type]) say('capture_up', `לוקח את ${the(captured)} ב-${capturedSq} עם ${the(mover)}: גם אם ${SIDE[them]} ייקח בחזרה, ${SIDE[me]} מרוויח בחילוף.`);
    else say('capture', `לוקח את ${the(captured)} ב-${capturedSq}.`);
  }
  if (mv.promotion) say('promotion', `מכתיר את הרגלי ל${NAME[mv.promotion]}.`);
  if ((mv.flags || '').includes('k') || (mv.flags || '').includes('q')) say('castle', 'מצריח: המלך עובר למקום בטוח והצריח נכנס למשחק.');

  // 2. Defence: stops a mate threat, or rescues a piece that was in danger.
  if (!c1.isCheckmate()) {
    const threatsBefore = mateThreats(Chess, fen);
    if (threatsBefore.length && !mateThreats(Chess, c1.fen()).length) say('stops_mate', `עוצר איום מט: ${SIDE[them]} איים לשחק ${threatsBefore[0]} ולתת מט.`);
  }
  for (const [s, p] of before) {
    if (p.color !== me || !inDanger(before, s)) continue;
    const now = s === best.from ? best.to : s;
    if (after.get(now)?.color !== me || inDanger(after, now)) continue;
    if (s === best.from) say('escape', `מוציא את ${the(p)} מסכנה: ב-${s} ${g(p, 'הוא היה מותקף', 'היא הייתה מותקפת')}.`);
    else say('defend', `מגן על ${the(p)} ב-${s}, ${g(p, 'שהיה מותקף', 'שהייתה מותקפת')}.`);
  }

  // 3. Attack: check, fork, threats from the moved piece, and lines it opens for other pieces.
  const targets = attacksFrom(after, best.to).filter(s => {
    const t = after.get(s); if (!t || t.color !== them) return false;
    return t.type === 'k' || VALUE[t.type] > VALUE[moved.type] || !attackersOf(after, s, them).length;
  });
  const check = c1.inCheck() && !c1.isCheckmate();
  const pieces = targets.filter(s => after.get(s)!.type !== 'k' && VALUE[after.get(s)!.type] >= 3)
    .sort((a, b) => VALUE[after.get(b)!.type] - VALUE[after.get(a)!.type]);
  const pawns = targets.filter(s => after.get(s)!.type === 'p');
  const safe = !inDanger(after, best.to); // a piece that can simply be taken threatens nothing
  const on = (s: string) => `${the(after.get(s)!)} ב-${s}`;
  if (safe && check && pieces.length) say('fork', `מזלג: ${the(moved)} ${g(moved, 'נותן', 'נותנת')} שח ובאותו זמן ${g(moved, 'תוקף', 'תוקפת')} את ${on(pieces[0])}.`);
  else if (safe && pieces.length >= 2) say('fork', `מזלג: ${the(moved)} ${g(moved, 'תוקף', 'תוקפת')} בבת אחת את ${on(pieces[0])} ואת ${on(pieces[1])}.`);
  else if (safe && (pieces.length || pawns.length)) say('threat', `מאיים לקחת את ${on(pieces[0] || pawns[0])}.`);
  for (const [s, p] of after) {
    if (p.color !== me || s === best.to || !'bqr'.includes(p.type)) continue;
    if (before.get(s)?.type !== p.type || before.get(s)?.color !== me) continue; // a castling rook is not a line opened
    const was = new Set(attacksFrom(before, s));
    const fresh = attacksFrom(after, s).find(t => !was.has(t) && after.get(t)?.color === them && (after.get(t)!.type === 'k' || VALUE[after.get(t)!.type] >= 3));
    if (!fresh) continue;
    if (after.get(fresh)!.type === 'k') say('discovered_check', `שח בגילוי: המהלך פותח את הקו של ${the(p)} ב-${s} אל המלך.`);
    else say('opens_line', `פותח קו: עכשיו ${the(p)} ב-${s} ${g(p, 'תוקף', 'תוקפת')} את ${the(after.get(fresh)!)} ב-${fresh}.`);
    break;
  }
  if (check && !reasons.some(r => r.key === 'fork' || r.key === 'discovered_check')) say('check', `נותן שח: ${SIDE[them]} חייב קודם כול להציל את המלך.`);

  // 4. Quiet moves: a pawn one step from promotion, development, the centre.
  if (mover.type === 'p' && !mv.promotion && best.to[1] === (me === 'w' ? '7' : '2')) say('push', `דוחף את הרגלי ל-${best.to}: עוד צעד אחד והוא מוכתר.`);
  if (!reasons.length) {
    const homeRank = me === 'w' ? '1' : '8';
    if ((mover.type === 'n' || mover.type === 'b') && best.from[1] === homeRank) say('develop', `מפתח את ${the(mover)} מהשורה האחורית למשחק.`);
    if (['d4', 'e4', 'd5', 'e5'].includes(best.to)) say('center', `תופס את המרכז ב-${best.to}.`);
  }

  // 5. Where the engine's line leads: mate, or the material balance after the steps shown.
  const last = steps[steps.length - 1];
  const materialBalance = (board: Board) => [...board.values()].reduce((sum, p) =>
    sum + (p.color === me ? VALUE[p.type] : -VALUE[p.type]), 0);
  const endPos = new Chess(last.fenAfter); const endMate = endPos.isCheckmate();
  const gain = materialBalance(readBoard(endPos)) - materialBalance(before);
  // The material count is only stated when the line ends after an exchange is over, not between a capture and its recapture.
  const lastWasCapture = !!last.captured;
  const settled = !(lastWasCapture && endPos.moves({ verbose: true }).some((m: any) => m.to === last.to));
  const endLabel = coachMoveLabel(last);
  if (endMate && steps.length > 1) say('line_mate', `בהמשך האפשרי הזה, ${endLabel} נותן מט.`);
  else if (settled && steps.length > 1 && gain !== 0) {
    const lastMaterialChange = steps.slice().reverse().find(step => step.captured || step.uci.length === 5);
    if (lastMaterialChange && lastMaterialChange !== best) {
      const label = coachMoveLabel(lastMaterialChange);
      if (gain > 0 && !reasons.some(r => r.key === 'capture_free')) {
        say('line_gain', `בהמשך האפשרי הזה, אחרי ${label}, ${SIDE[me]} מרוויח ${points(gain)} חומר.`);
      } else if (gain < 0) {
        say('line_sacrifice', `בהמשך האפשרי הזה, אחרי ${label}, מאזן החומר של ${SIDE[me]} יורד ב-${points(-gain)}.`);
      }
    }
  }
  if (!reasons.length) say('quiet', 'זה המסע שמופיע ראשון בהמלצת המנוע.');

  // At most three reasons from the board, then where the line leads.
  const line = reasons.filter(r => r.key.startsWith('line_'));
  const board = reasons.filter(r => !r.key.startsWith('line_')).slice(0, 3);
  return { fen, bestSan: best.san, mover: me, reasons: [...board, ...line].slice(0, 4), steps };
}

// Compare two branches from the same position. Never replay the opponent's
// actual game move as an engine response to a different position.
export function moveComparison(Chess: ChessCtor, fen: string, played: string, row: {
  bestUci?: string; afterBestUci?: string; whiteChanceBefore?: number; whiteChanceAfter?: number;
}) {
  if (!row?.bestUci) return null;
  const [actual, reply] = lineSteps(Chess, fen, [played, row.afterBestUci || '']);
  const best = explainBestMove(Chess, fen, [row.bestUci]);
  if (!actual || !best) return null;
  const same = played === row.bestUci;
  const counter = reply && explainBestMove(Chess, actual.fenAfter, [reply.uci]);
  const side = (n: number) => Math.round((actual.color === 'w' ? n : 100 - n) * 10) / 10;
  const chances = [row.whiteChanceBefore, row.whiteChanceAfter].every(n => Number.isFinite(n) && n >= 0 && n <= 100)
    ? [side(row.whiteChanceBefore), side(row.whiteChanceAfter)] : null;
  const alternativeReply = !same && reply ? lineSteps(Chess, best.steps[0].fenAfter, [reply.uci])[0] : undefined;
  const avoidsReply = !same && !!reply && !alternativeReply;
  const escapes = alternativeReply && reply.san.endsWith('#') && !alternativeReply.san.endsWith('#')
    ? new Chess(alternativeReply.fenAfter).moves().slice(0, 3) : [];
  const facts = (ex: CoachExplanation) => ex?.reasons.filter(r => r.key !== 'quiet').map(r => r.text) || [];
  return { actual, reply, best: best.steps[0], same, chances, avoidsReply, alternativeReply, escapes, reasons: facts(best), counter: facts(counter) };
}
