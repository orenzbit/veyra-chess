// Generic opening unit loop: the same learning rhythm for every repertoire line, driven only by the line's
// SAN list and the trained side. No DOM, no rules engine, no storage — scripts/check-opening-loop.mjs runs it.
//
// The rhythm (original Veyra implementation of a general learning method):
//   learn       — play the line with the next move shown, so the first pass is about seeing the shape.
//   practice    — play it again with no help shown; recall is the point. Graded hints cost, mistakes are kept.
//   review      — return only to the hardest positions (mistakes + helped), until each is played correctly.
//   reconstruct — play the whole line from the start with nothing shown. A messy pass loops back through
//                 review once, then reconstructs again; the loop always terminates.
//   complete    — summary state; the UI marks progress and suggests the next line.

export type LoopStage = 'learn' | 'practice' | 'review' | 'reconstruct' | 'complete';

export interface LoopState {
  stage: LoopStage;
  ply: number; // current ply in learn/practice/reconstruct; in review, the queue head
  queue: number[]; // review queue of decision plies, hardest first-seen order
  mistakes: number[]; // decision plies missed at least once (practice/reconstruct)
  helped: number[]; // decision plies where any hint was used
  hintLevel: number; // 0..3 for the current position
  hintCost: number; // total hint cost paid in this unit
  wrongAttempts: number;
  stageMistakes: number[]; // mistakes made in the current reconstruct pass
  reconstructPass: number; // 1-based
  lastEvent: string;
}

export const LOOP_STAGES: LoopStage[] = ['learn', 'practice', 'review', 'reconstruct', 'complete'];

export function decisionPlies(totalPlies: number, userIsWhite: boolean): number[] {
  const out: number[] = [];
  for (let i = 0; i < totalPlies; i++) if ((i % 2 === 0) === userIsWhite) out.push(i);
  return out;
}

export function createLoop(totalPlies: number, userIsWhite: boolean): LoopState {
  return {
    stage: totalPlies > 0 ? 'learn' : 'complete',
    ply: 0,
    queue: [],
    mistakes: [],
    helped: [],
    hintLevel: 0,
    hintCost: 0,
    wrongAttempts: 0,
    stageMistakes: [],
    reconstructPass: 1,
    lastEvent: 'start',
  };
}

const uniq = (arr: number[]) => [...new Set(arr)].sort((a, b) => a - b);

/** The ply the board should show now. In review this is the queue head; in complete it is past the end. */
export function currentPly(state: LoopState, totalPlies: number): number {
  if (state.stage === 'complete') return totalPlies;
  if (state.stage === 'review') return state.queue.length ? state.queue[0] : totalPlies;
  return Math.min(state.ply, totalPlies);
}

export function isUserTurn(state: LoopState, totalPlies: number, userIsWhite: boolean): boolean {
  const ply = currentPly(state, totalPlies);
  return ply < totalPlies && (ply % 2 === 0) === userIsWhite;
}

/** Decisions still ahead in this stage, for the "moves left" counter. */
export function decisionsLeft(state: LoopState, totalPlies: number, userIsWhite: boolean): number {
  if (state.stage === 'complete') return 0;
  if (state.stage === 'review') return state.queue.length;
  return decisionPlies(totalPlies, userIsWhite).filter((p) => p >= state.ply).length;
}

/** Overall unit progress 0..1, weighted so finishing a stage always visibly moves the bar. */
export function loopProgress(state: LoopState, totalPlies: number, userIsWhite: boolean): number {
  if (state.stage === 'complete' || totalPlies === 0) return 1;
  const decisions = Math.max(1, decisionPlies(totalPlies, userIsWhite).length);
  const doneInStage = state.stage === 'review'
    ? 1 - state.queue.length / Math.max(1, uniq([...state.mistakes, ...state.helped]).length)
    : decisionPlies(totalPlies, userIsWhite).filter((p) => p < state.ply).length / decisions;
  const stageIndex = LOOP_STAGES.indexOf(state.stage);
  return Math.min(1, (stageIndex + Math.max(0, Math.min(1, doneInStage))) / (LOOP_STAGES.length - 1));
}

function enterStage(state: LoopState, stage: LoopStage, totalPlies: number): LoopState {
  if (stage === 'review') {
    const queue = uniq([...state.mistakes, ...state.helped]);
    if (!queue.length) return enterStage(state, 'reconstruct', totalPlies);
    return { ...state, stage, queue, ply: queue[0], hintLevel: 0, lastEvent: 'review' };
  }
  if (stage === 'reconstruct') {
    return { ...state, stage, ply: 0, queue: [], hintLevel: 0, stageMistakes: [], lastEvent: 'reconstruct' };
  }
  if (stage === 'complete') return { ...state, stage, ply: totalPlies, queue: [], hintLevel: 0, lastEvent: 'complete' };
  return { ...state, stage, ply: 0, hintLevel: 0, lastEvent: stage };
}

function advance(state: LoopState, totalPlies: number): LoopState {
  // One ply (user or opponent) has been played correctly in a linear stage.
  const ply = state.ply + 1;
  if (ply < totalPlies) return { ...state, ply, hintLevel: 0, lastEvent: 'advance' };
  if (state.stage === 'learn') return enterStage({ ...state, ply }, 'practice', totalPlies);
  if (state.stage === 'practice') return enterStage({ ...state, ply }, 'review', totalPlies);
  if (state.stage === 'reconstruct') {
    if (state.stageMistakes.length && state.reconstructPass < 2) {
      const retry = { ...state, ply, mistakes: uniq([...state.mistakes, ...state.stageMistakes]), reconstructPass: state.reconstructPass + 1 };
      return enterStage(retry, 'review', totalPlies);
    }
    return enterStage({ ...state, ply }, 'complete', totalPlies);
  }
  return { ...state, ply, hintLevel: 0 };
}

/** Opponent auto-move in a linear stage. Review positions are isolated decisions, so there is no opponent ply. */
export function applyOpponentMove(state: LoopState, totalPlies: number): LoopState {
  if (state.stage === 'review' || state.stage === 'complete') return state;
  return advance(state, totalPlies);
}

/**
 * Judge a user move at the current decision ply. A wrong move never advances: the learner must find the
 * line move before continuing (forced correction), and the position joins the hardest-moves queue.
 */
export function applyVerdict(state: LoopState, totalPlies: number, correct: boolean): LoopState {
  if (state.stage === 'complete') return state;
  const ply = currentPly(state, totalPlies);
  if (!correct) {
    const mistakes = state.stage === 'learn' ? state.mistakes : uniq([...state.mistakes, ply]);
    const stageMistakes = state.stage === 'reconstruct' ? uniq([...state.stageMistakes, ply]) : state.stageMistakes;
    return { ...state, mistakes, stageMistakes, wrongAttempts: state.wrongAttempts + 1, lastEvent: 'wrong' };
  }
  if (state.stage === 'review') {
    const queue = state.queue.slice(1);
    if (queue.length) return { ...state, queue, ply: queue[0], hintLevel: 0, lastEvent: 'review-next' };
    return enterStage({ ...state, queue }, 'reconstruct', totalPlies);
  }
  return advance(state, totalPlies);
}

/** Graded hint: 1 = idea, 2 = piece/area, 3 = the move. Each level costs its level; helped positions return in review. */
export function requestHint(state: LoopState, totalPlies: number): LoopState {
  if (state.stage === 'complete' || state.stage === 'learn') return state;
  const level = Math.min(3, state.hintLevel + 1);
  if (level === state.hintLevel) return state;
  const ply = currentPly(state, totalPlies);
  return {
    ...state,
    hintLevel: level,
    hintCost: state.hintCost + level,
    helped: uniq([...state.helped, ply]),
    lastEvent: 'hint',
  };
}

const PIECE_HE: Record<string, string> = { N: 'פרש', B: 'רץ', R: 'צריח', Q: 'מלכה', K: 'מלך' };
const PIECE_EN: Record<string, string> = { N: 'knight', B: 'bishop', R: 'rook', Q: 'queen', K: 'king' };

/**
 * Original generic hint text for a SAN move. Level 1 names the idea the move shape suggests, level 2 the
 * piece (and origin square when the UI resolved it), level 3 the move itself. An explanation from the
 * data, when present, is preferred at level 1 by the caller.
 */
export function hintText(san: string, level: number, en: boolean, fromSquare?: string): string {
  const plain = String(san || '').replace(/[+#!?]+$/, '');
  if (level >= 3) return en ? `Play ${plain}.` : `שחק ${plain}.`;
  const piece = /^[NBRQK]/.test(plain) ? plain[0] : '';
  if (level === 2) {
    const name = piece ? (en ? PIECE_EN[piece] : PIECE_HE[piece]) : (en ? 'pawn' : 'רגלי');
    const from = fromSquare ? (en ? ` from ${fromSquare}` : ` מ־${fromSquare}`) : '';
    return en ? `Move your ${name}${from}.` : `הזז את ה${name}${from}.`;
  }
  if (/^O-O/.test(plain)) return en ? 'King safety first: castle.' : 'בטיחות המלך קודם: הצרח.';
  if (plain.includes('x')) return en ? 'A capture is the point here — take something.' : 'הנקודה כאן היא לכידה — קח משהו.';
  if (/^[a-h]/.test(plain) && /[a-h][45]/.test(plain)) return en ? 'Claim central space with a pawn.' : 'תפוס מרחב במרכז עם רגלי.';
  if (piece === 'N' || piece === 'B') return en ? 'Develop a minor piece toward the centre.' : 'פתח כלי קל לכיוון המרכז.';
  if (piece === 'Q') return en ? 'Bring the queen to a square where she supports the plan.' : 'הבא את המלכה למשבצת שתומכת בתוכנית.';
  if (piece === 'R') return en ? 'Put the rook on the file that is about to open.' : 'שים את הצריח על הטור שעומד להיפתח.';
  if (piece === 'K') return en ? 'Improve the king before the position opens.' : 'שפר את המלך לפני שהעמדה נפתחת.';
  return en ? 'A pawn move changes the structure — look for the break.' : 'מסע רגלי משנה את המבנה — חפש את הפריצה.';
}

/** Soft recommended order: starred core first, then shorter lines, then name. Nothing is locked. */
export function recommendedOrder<T extends { id: string; name?: string; star?: boolean; moves: unknown[] }>(lines: T[]): T[] {
  return [...lines].sort((a, b) =>
    Number(!!b.star) - Number(!!a.star) ||
    a.moves.length - b.moves.length ||
    String(a.name || a.id).localeCompare(String(b.name || b.id)));
}

/** First unlearned line in recommended order — the "next" suggestion. Null when everything is learned. */
export function nextRecommended<T extends { id: string; name?: string; star?: boolean; moves: unknown[] }>(
  lines: T[], learnedIds: Set<string> | string[], afterId?: string,
): T | null {
  const learned = learnedIds instanceof Set ? learnedIds : new Set(learnedIds);
  const ordered = recommendedOrder(lines);
  const start = afterId ? ordered.findIndex((l) => l.id === afterId) + 1 : 0;
  for (let i = 0; i < ordered.length; i++) {
    const line = ordered[(start + i) % ordered.length];
    if (!learned.has(line.id)) return line;
  }
  return null;
}

/** Whether a completed unit also earns the existing "learned" mark: reconstruction was nearly clean. */
export function earnsLearnedMark(state: LoopState): boolean {
  return state.stage === 'complete' && state.stageMistakes.length <= 1 && state.hintCost <= 6;
}
