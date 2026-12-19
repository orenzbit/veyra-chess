/** Material, in pawns (at least 1), that a sound move deliberately gives up. Display-only: never read by classification, accuracy or rating. */
export interface ReviewSacrifice {
  material: number;
}

export interface ReviewMoveMetrics {
  index: number;
  classification?: string;
  whiteChanceBefore?: number;
  whiteChanceAfter?: number;
  /** Centipawn loss of the mover's own move (absent for book/forced moves and for analyses made before ACPL existed). */
  cpLoss?: number;
  /** Present only when the move gives up material and its classification is in SOUND_SACRIFICE_CLASSES. */
  sacrifice?: ReviewSacrifice;
}

/**
 * Classes where a material sacrifice counts as successful. Moves classified inaccuracy, mistake, miss or blunder
 * never qualify, and neither do book and forced moves (not the player's own decision).
 */
export const SOUND_SACRIFICE_CLASSES: ReadonlyArray<string> = ["brilliant", "great", "best", "excellent", "good"];

/** The sacrifice badge data for a move, or null. `sacrificedMaterial` is the value analyzeGameMoves() already computes for "brilliant". */
export function soundSacrifice(classification: string, sacrificedMaterial: number): ReviewSacrifice | null {
  if (!SOUND_SACRIFICE_CLASSES.includes(classification)) return null;
  const material = Math.round(sacrificedMaterial);
  return Number.isFinite(material) && material >= 1 ? { material } : null;
}

export interface ReviewClassificationInput {
  drop: number;
  /** Finite, non-mating evaluations only. Do not infer material from a mate sentinel. */
  ordinaryCpLoss?: number | null;
  verifiedForkLoss?: boolean;
  verifiedForkOffer?: boolean;
  bestUci: string | null;
  playedUci: string;
  legalMoveCount: number;
  isBookMove: boolean;
  movingPieceType?: string;
  capturedPieceType?: string;
  moverChanceBefore?: number;
  moverChanceAfter?: number;
  isMateMove?: boolean;
  /** Net material (in pawns) the move gives up: the moved piece (materialSacrifice) or another piece it chose to leave hanging (passiveSacrifice). */
  sacrificedMaterial?: number;
  /** The mover's winning chance (0..100) after the best alternative to the played best move, if measured. */
  moverSecondBestChance?: number | null;
  /** The move recaptures on the square where the opponent just captured. */
  isRecapture?: boolean;
}

const PIECE_VALUE: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/**
 * Net material, in pawns, that a piece move gives up on its destination square: the moved piece's value,
 * minus what it captured, minus what the mover wins back by recapturing. 0 when the piece cannot be taken
 * or when the exchange is even. Pawn and king moves are never counted as sacrifices.
 */
export function materialSacrifice(Chess: new (fen?: string) => any, afterFen: string, mover: { from: string; to: string; piece?: string; captured?: string; promotion?: string | null }): number {
  const movedType = mover.promotion || mover.piece;
  if (!movedType || movedType === "p" || movedType === "k") return 0;
  const after = new Chess(afterFen);
  const captures = after.moves({ verbose: true }).filter((move: any) => move.to === mover.to && move.captured);
  if (!captures.length) return 0;
  const won = mover.captured ? PIECE_VALUE[mover.captured] || 0 : 0;
  let worst = 0;
  for (const capture of captures) {
    const reply = new Chess(afterFen);
    reply.move(capture);
    const canRecapture = reply.moves({ verbose: true }).some((move: any) => move.to === mover.to && move.captured);
    const net = PIECE_VALUE[movedType] - won - (canRecapture ? PIECE_VALUE[capture.piece] || 0 : 0);
    worst = Math.max(worst, net);
  }
  return worst;
}

/**
 * Static exchange evaluation: material, in pawns, that the side playing `capture` nets when both sides keep
 * recapturing on that square with their least valuable piece, each side free to stop when it would lose more.
 */
export function exchangeGain(Chess: new (fen?: string) => any, fen: string, capture: { from: string; to: string; captured?: string; promotion?: string | null }): number {
  const position = new Chess(fen);
  position.move({ from: capture.from, to: capture.to, promotion: capture.promotion || undefined });
  const recaptures = position.moves({ verbose: true }).filter((move: any) => move.to === capture.to && move.captured);
  const gained = PIECE_VALUE[capture.captured || ""] || 0;
  if (!recaptures.length) return gained;
  // Least valuable attacker first; the king goes last (moves() only offers it when the square is safe).
  const order = (move: any) => move.piece === "k" ? 100 : PIECE_VALUE[move.piece] ?? 99;
  const cheapest = recaptures.reduce((least: any, move: any) => order(move) < order(least) ? move : least);
  return gained - Math.max(0, exchangeGain(Chess, position.fen(), cheapest));
}

/**
 * Passive sacrifice: net material, in pawns, that the opponent wins by taking one of the mover's other pieces
 * left en prise (not the piece that just moved). Each capture is scored by a full exchange on its square, minus
 * the mover's best winning capture elsewhere afterwards and minus what the move itself captured. Only material
 * is counted, so a piece that cannot be taken because of a mate threat still counts as offered; the engine
 * decides whether the offer is sound.
 */
export function hangingMaterial(Chess: new (fen?: string) => any, afterFen: string, mover: { to: string; captured?: string }): number {
  const after = new Chess(afterFen);
  const won = mover.captured ? PIECE_VALUE[mover.captured] || 0 : 0;
  let worst = 0;
  for (const capture of after.moves({ verbose: true })) {
    // Pawns (value 1) can never reach the 2-pawn sacrifice threshold, and the moved piece is materialSacrifice()'s job.
    if (!capture.captured || capture.captured === "p" || capture.to === mover.to) continue;
    const taken = exchangeGain(Chess, afterFen, capture);
    if (taken - won < 2) continue;
    const reply = new Chess(afterFen);
    reply.move(capture);
    const replyFen = reply.fen();
    let comeback = 0;
    for (const back of reply.moves({ verbose: true })) {
      if (back.captured && back.to !== capture.to) comeback = Math.max(comeback, exchangeGain(Chess, replyFen, back));
    }
    worst = Math.max(worst, taken - comeback - won);
  }
  return worst;
}

/**
 * Passive sacrifice actually chosen by the move: hangingMaterial() of the played move minus the least material
 * any legal alternative would give up. A fork, where every move loses material, therefore does not count;
 * leaving a piece en prise when it could have been saved (e.g. ignoring an attacked knight to threaten mate) does.
 */
export function passiveSacrifice(Chess: new (fen?: string) => any, beforeFen: string, afterFen: string, mover: { from: string; to: string; captured?: string; promotion?: string | null }): number {
  const offered = hangingMaterial(Chess, afterFen, mover);
  if (offered < 2) return 0;
  let leastLoss = Infinity;
  for (const alternative of new Chess(beforeFen).moves({ verbose: true })) {
    if (alternative.from === mover.from && alternative.to === mover.to && (alternative.promotion || null) === (mover.promotion || null)) continue;
    const position = new Chess(beforeFen);
    position.move(alternative);
    const fen = position.fen();
    leastLoss = Math.min(leastLoss, Math.max(materialSacrifice(Chess, fen, alternative), hangingMaterial(Chess, fen, alternative)));
    if (leastLoss <= 0) break;
  }
  return Number.isFinite(leastLoss) ? Math.max(0, offered - leastLoss) : 0;
}

// Check a conditional line independently of the engine's preferred reply. Only
// describe a fork if every legal answer to the check permits the material win.
export function winningKnightFork(Chess: new (fen?: string) => any, position: any, target: string, cost: number) {
  const victim = position.get(target);
  if (!victim || victim.color === position.turn() || !['q', 'r'].includes(victim.type)) return null;
  for (const check of position.moves({ verbose: true, piece: 'n' })) {
    if (check.piece !== 'n' || !check.san.endsWith('+')) continue;
    const checked = new Chess(check.after);
    // A discovered check by another piece is not a royal fork.
    const king = checked.board().flat().find(p => p?.type === 'k' && p.color === victim.color);
    const attacks = (s: string) => Math.abs((s.charCodeAt(0) - check.to.charCodeAt(0)) * (Number(s[1]) - Number(check.to[1]))) === 2;
    if (!king || !attacks(king.square) || !attacks(target)) continue;
    const evasions = checked.moves({ verbose: true });
    let example = '';
    if (evasions.length && evasions.every(evade => {
      const next = new Chess(evade.after);
      const take = next.moves({ verbose: true, square: check.to }).find(m =>
        m.from === check.to && m.piece === 'n' && m.to === target && m.captured === victim.type);
      if (!take) return false;
      const end = new Chess(take.after);
      const responses = end.moves({ verbose: true });
      if ((!responses.length && !end.isCheckmate()) || responses.some(m => m.san.endsWith('#'))) return false;
      const recapture = responses.some(m => m.to === target && m.captured) ? PIECE_VALUE.n : 0;
      const gain = PIECE_VALUE[victim.type] + (PIECE_VALUE[check.captured] || 0) - (PIECE_VALUE[evade.captured] || 0);
      example ||= evade.san + ' ' + take.san;
      return gain > cost + recapture;
    })) return { check: check.san, target: victim.type, example };
  }
  return null;
}

/** A conditional trap earns extra credit only if every legal capture of the
 * offered piece permits a profitable checking fork of the capturing piece. */
export function forkOfferMaterial(Chess: new (fen?: string) => any, after: any, to: string, captured?: string): number {
  const piece = after.get(to);
  const cost = PIECE_VALUE[piece?.type] || 0;
  const offered = cost - (PIECE_VALUE[captured] || 0);
  if (offered < 2) return 0;
  const takes = after.moves({ verbose: true }).filter(m => m.to === to && m.captured);
  if (!takes.length || !takes.every(m => {
    if (m.piece !== "q" && m.piece !== "r") return false;
    const accepted = new Chess(m.after);
    if (accepted.moves({ verbose: true }).some(reply => reply.to === to && reply.captured)) return false;
    return Boolean(winningKnightFork(Chess, accepted, to, cost));
  })) return 0;
  return offered;
}

function preservesEdge(drop: number, after: number, loss?: number | null) {
  return drop >= 0 && drop < 0.15 && after >= 200 / 3 && Number.isFinite(loss) && loss < 300;
}

export const GREAT_MOVE_GAP = 15;

/** Keeps the review screen's move-classification thresholds in one testable place. */
export function classifyReviewMove(input: ReviewClassificationInput): string {
  const {
    drop,
    bestUci,
    playedUci,
    legalMoveCount,
    isBookMove,
    moverChanceBefore = 50,
    moverChanceAfter = 50,
    isMateMove = false,
    sacrificedMaterial = 0,
    moverSecondBestChance = null,
    isRecapture = false
  } = input;

  if (isBookMove) return "book";
  if (legalMoveCount === 1) return "forced";
  if (isMateMove) return "best";

  // Brilliant: a sound piece sacrifice (at least 2 pawns of material offered, either the moved piece or another
  // piece left hanging) that is the best or a near-best move, keeps the mover out of a losing position, and was
  // not played from an already crushing position.
  const tacticalOffer = input.verifiedForkOffer && preservesEdge(drop, moverChanceAfter, input.ordinaryCpLoss);
  if ((bestUci === playedUci || drop <= 0.01 || tacticalOffer) && sacrificedMaterial >= 2 && moverChanceAfter >= 45 && moverChanceBefore < 90) {
    return "brilliant";
  }
  if (bestUci === playedUci) {
    // Great: the only good move. Every alternative loses at least 15% winning chance; obvious recaptures excluded.
    const onlyGoodMove = typeof moverSecondBestChance === "number" && moverChanceBefore - moverSecondBestChance >= GREAT_MOVE_GAP;
    return onlyGoodMove && !isRecapture ? "great" : "best";
  }

  // Still clearly winning after the move (≥ 92%, about +7): the lost chance is noise, never a mistake or blunder.
  const stillCrushing = moverChanceAfter >= 92;
  // Miss: was winning (≥ 70%), let at least 15% slip, but is still holding the game (≥ 42%).
  if (moverChanceBefore >= 70 && drop >= 0.15 && moverChanceAfter >= 42 && !stillCrushing) return "miss";

  // At the ends of the sigmoid, the percentage alone can hide a whole piece of
  // evaluation loss or call a modest reduction of a winning edge a mistake.
  // Keep the ordinary thresholds for swings, missed mates and legacy analyses.
  const loss = input.ordinaryCpLoss;
  if (Number.isFinite(loss)) {
    if (input.verifiedForkLoss && moverChanceBefore <= 10 && moverChanceAfter <= 5 && loss >= 300) return "mistake";
    if (drop >= 0.10 && preservesEdge(drop, moverChanceAfter, loss)) return "inaccuracy";
  }

  // Expected-points scale (drop = lost winning chance, 0..1): excellent ≤ 2%, good ≤ 5%, inaccuracy ≤ 10%.
  if (drop <= 0.02) return "excellent";
  if (drop <= 0.05) return "good";
  if (stillCrushing) return drop >= 0.20 ? "inaccuracy" : "good";
  // Blunder: a big loss that leaves the mover worse than winning.
  if ((drop >= 0.25 && moverChanceAfter < 60) || (drop >= 0.20 && moverChanceAfter < 35)) return "blunder";
  if (drop >= 0.10) return "mistake";
  return "inaccuracy";
}

export interface ReviewHistoryMove {
  from: string;
  to: string;
  san: string;
  promotion?: string | null;
  captured?: string;
  /** FEN before the move (present on rules-library verbose history). */
  before?: string;
}

export interface CachedPositionSearch {
  fen: string;
  score: number;
  bestUci: string | null;
  depth: number;
}

/** `alternatives`: UCI of every legal move, sent when the played move may be the best one (for "great"). */
export type ReviewEngine = (fen: string, afterFen: string, mover: ReviewHistoryMove, cachedBefore?: CachedPositionSearch, alternatives?: string[]) => Promise<any>;

export interface AnalyzeGameOptions {
  /** Rules constructor: window.ChessLib.Chess in the browser, rules-src/chess-compat.mjs in Node. */
  Chess: new (fen?: string) => any;
  analyzePosition: ReviewEngine;
  openingLines: Set<string>;
  /** Runs before each move is analyzed; throw to stop (e.g. the DNA owner check). */
  beforeMove?: (index: number) => void;
  onMoveAnalyzed?: (index: number, total: number, result: any) => void;
}

export class ReviewAnalysisError extends Error {
  moveIndex: number;
  reason: "illegal-move" | "engine";
  cause?: unknown;
  constructor(message: string, moveIndex: number, reason: "illegal-move" | "engine", cause?: unknown) {
    super(message);
    this.name = "ReviewAnalysisError";
    this.moveIndex = moveIndex;
    this.reason = reason;
    this.cause = cause;
  }
}

const STANDARD_START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

// Same seed rule as src/replay.ts: a [SetUp]/[FEN] game or a review-board history does not start from the standard position.
function customStartFen(history: ReviewHistoryMove[]): string | undefined {
  const start = history[0]?.before;
  return start && start !== STANDARD_START_FEN ? start : undefined;
}

/** Per-move centipawn loss is capped so a single blunder (or a mate swing) cannot dominate the average. */
export const CP_LOSS_CAP = 1000;
const MATE_SCORE_THRESHOLD = 90000;

/** Scores are already in White's perspective. The win probability is a separate, nonlinear scale. */
// chessy-ai-fast ABI v2 returns +/- (1,000,000 - plies) for forced mates.
// Legacy sentinels only identify a side. Never infer distance from those or from the PGN.
export function mateDistance(cp?: number | null): number | null {
  if (!Number.isInteger(cp)) return null;
  const plies = 1_000_000 - Math.abs(cp);
  return plies >= 1 && plies <= 111 ? Math.ceil(plies / 2) : null;
}

export function reviewScoreText(cp?: number | null, lang = "he"): string {
  if (!Number.isFinite(cp)) return "—";
  if (Math.abs(cp) >= MATE_SCORE_THRESHOLD) {
    const distance = mateDistance(cp);
    if (distance !== null) {
      if (lang === "en") return (cp > 0 ? "White" : "Black") + " mates in " + distance;
      return "מט ב־" + distance + (cp > 0 ? " ללבן" : " לשחור");
    }
    if (lang === "en") return cp > 0 ? "White mates" : "Black mates";
    return cp > 0 ? "מט ללבן" : "מט לשחור";
  }
  return (cp > 0 ? "+" : "") + (cp / 100).toFixed(2);
}

/** Engine scores are White-perspective centipawns; mate scores (|score| >= 90000) map to +/-1000 before any difference. */
function normalizeEngineCp(score: number): number {
  if (score >= MATE_SCORE_THRESHOLD) return CP_LOSS_CAP;
  if (score <= -MATE_SCORE_THRESHOLD) return -CP_LOSS_CAP;
  return score;
}

export interface CentipawnLossInput {
  /** White-perspective centipawns of the best line before the move (engine `bestScore`). */
  bestScore?: number | null;
  /** White-perspective centipawns of the position after the played move (engine `afterScore`). */
  afterScore?: number | null;
  moverColor: "w" | "b";
  bestUci?: string | null;
  playedUci: string;
  isBookMove: boolean;
  legalMoveCount: number;
  isMateMove?: boolean;
}

/**
 * Centipawn loss of the mover's own move: max(0, best - played) in the mover's perspective, capped at 1000.
 * Returns null (no value) for book and forced moves and when the engine did not report both scores.
 * Playing the engine's best move, or delivering mate, is a loss of 0 (the two searches differ by one ply of depth).
 */
export function computeCentipawnLoss(input: CentipawnLossInput): number | null {
  if (input.isBookMove || input.legalMoveCount === 1) return null;
  if (!Number.isFinite(input.bestScore) || !Number.isFinite(input.afterScore)) return null;
  if (input.isMateMove || (input.bestUci && input.bestUci === input.playedUci)) return 0;
  const sign = input.moverColor === "w" ? 1 : -1;
  const best = sign * normalizeEngineCp(input.bestScore as number);
  const played = sign * normalizeEngineCp(input.afterScore as number);
  return Math.min(CP_LOSS_CAP, Math.max(0, Math.round(best - played)));
}

/** Average centipawn loss over the moves that carry a `cpLoss`, one decimal; null when there are none. */
export function averageCentipawnLoss(moves: ReadonlyArray<{ cpLoss?: number | null }>): number | null {
  const losses = moves.map(move => move.cpLoss).filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (!losses.length) return null;
  return Math.round((losses.reduce((sum, value) => sum + value, 0) / losses.length) * 10) / 10;
}

export function isBookPrefix(history: ReviewHistoryMove[], index: number, openingLines: Set<string>): boolean {
  if (customStartFen(history)) return false;
  const sequence = history.slice(0, index + 1).map(move => move.san).join(" ");
  for (const line of openingLines) if (line === sequence || line.startsWith(sequence + " ")) return true;
  return false;
}

const BOOK_EXPLANATION = { he: "מהלך תיאוריה מוכר מספר הפתיחות.", en: "A known opening-theory move." } as const;

/** The page language: setLang() keeps document.documentElement.lang in step with getLang(). */
function bookExplanation(): string {
  return BOOK_EXPLANATION[typeof document !== "undefined" && document.documentElement?.lang === "en" ? "en" : "he"];
}

/**
 * The per-move review loop shared by the Review screen, Chess DNA and scripts/review-benchmark.mjs,
 * so the benchmark measures exactly the code the app runs.
 */
export async function analyzeGameMoves(history: ReviewHistoryMove[], options: AnalyzeGameOptions): Promise<any[]> {
  const { Chess, analyzePosition, openingLines, beforeMove, onMoveAnalyzed } = options;
  const results: any[] = [];
  const startFen = customStartFen(history);
  const replay = startFen ? new Chess(startFen) : new Chess();
  // The position after move i is the position before move i+1, so its search is passed on instead of repeated.
  let previousAfter: CachedPositionSearch | undefined;
  for (let i = 0; i < history.length; i++) {
    beforeMove?.(i);
    const mover = history[i];
    const before = replay.fen();
    const temp = new Chess(before);
    const legalMoveCount = temp.moves().length;
    const playedUci = mover.from + mover.to + (mover.promotion || "");
    const afterState = new Chess(before);
    if (!afterState.move({ from: mover.from, to: mover.to, promotion: mover.promotion || undefined })) {
      throw new ReviewAnalysisError("Illegal move at ply " + (i + 1), i, "illegal-move");
    }
    const afterFen = afterState.fen();
    const isBookMove = isBookPrefix(history, i, openingLines);
    const cachedBefore = previousAfter?.fen === before ? previousAfter : undefined;
    const isRecapture = i > 0 && Boolean(mover.captured) && Boolean(history[i - 1].captured) && history[i - 1].to === mover.to;
    // Alternatives are only needed when the played move may be the engine's best (the "great" check);
    // recaptures can never be "great", so they skip it.
    const mayBeBest = !cachedBefore || cachedBefore.bestUci === null || cachedBefore.bestUci === playedUci;
    const alternatives = legalMoveCount > 1 && !isBookMove && !isRecapture && mayBeBest
      ? temp.moves({ verbose: true }).map((move: any) => move.from + move.to + (move.promotion || ""))
      : undefined;
    let r: any;
    try {
      r = await analyzePosition(before, afterFen, mover, cachedBefore, alternatives);
    } catch (error) {
      throw new ReviewAnalysisError("Engine analysis failed at ply " + (i + 1) + ": " + String((error as Error)?.message || error), i, "engine", error);
    }
    previousAfter = Number.isFinite(r.afterScore)
      ? { fen: afterFen, score: r.afterScore, bestUci: r.afterBestUci ?? null, depth: r.afterDepth }
      : undefined;
    const moverColor = before.split(" ")[1] === "w" ? "w" : "b";
    // a mated side has no move to search, so the engine scores the final position 0 (50%); the mover has won it
    const whiteChanceAfter = afterState.isCheckmate() ? (moverColor === "w" ? 100 : 0) : r.whiteChanceAfter;
    const moverChanceBefore = moverColor === "w" ? r.whiteChanceBest : 100 - r.whiteChanceBest;
    const moverChanceAfter = moverColor === "w" ? whiteChanceAfter : 100 - whiteChanceAfter;
    const isMateMove = Boolean(r.isMateMove || afterState.isCheckmate());
    const cpLoss = computeCentipawnLoss({
      bestScore: r.bestScore, afterScore: r.afterScore, moverColor, bestUci: r.bestUci, playedUci, isBookMove, legalMoveCount, isMateMove
    });
    const ordinaryCpLoss = Math.abs(r.bestScore) < MATE_SCORE_THRESHOLD && Math.abs(r.afterScore) < MATE_SCORE_THRESHOLD ? cpLoss : null;
    // Keep the ordinary sacrifice path for best and near-best moves. Only proven fork offers get extra latitude.
    const mayBeBrilliant = !isMateMove && (r.bestUci === playedUci || r.drop <= 0.01);
    const forkOffer = !mayBeBrilliant && !isMateMove && moverChanceBefore < 90 &&
      preservesEdge(r.drop, moverChanceAfter, ordinaryCpLoss)
      ? forkOfferMaterial(Chess, afterState, mover.to, mover.captured) : 0;
    const sacrificedMaterial = mayBeBrilliant
      ? Math.max(materialSacrifice(Chess, afterFen, { ...mover, piece: temp.get(mover.from)?.type }), passiveSacrifice(Chess, before, afterFen, mover))
      : forkOffer;
    // A large score change in a lost position often just reflects search depth.
    // Require a concrete material loss before overriding the probability grade.
    const verifiedForkLoss = ordinaryCpLoss >= 300 && moverChanceBefore <= 10 && moverChanceAfter <= 5 &&
      Boolean(winningKnightFork(Chess, afterState, mover.to, PIECE_VALUE[mover.captured] || 0));
    const classification = classifyReviewMove({
      ordinaryCpLoss,
      verifiedForkLoss,
      verifiedForkOffer: forkOffer > 0,
      drop: isMateMove ? 0 : r.drop,
      bestUci: r.bestUci,
      playedUci,
      legalMoveCount,
      isBookMove,
      movingPieceType: temp.get(mover.from)?.type,
      capturedPieceType: mover.captured,
      moverChanceBefore,
      moverChanceAfter,
      isMateMove,
      sacrificedMaterial,
      moverSecondBestChance: r.moverSecondBestChance ?? null,
      isRecapture
    });
    const sacrifice = soundSacrifice(classification, sacrificedMaterial);
    results.push({ ...r, playedUci, classification, ...(classification === "book" ? { explanation: bookExplanation() } : {}), whiteChanceBefore: r.whiteChanceBest, whiteChanceAfter, index: i, ...(sacrifice ? { sacrifice } : {}), ...(cpLoss === null ? {} : { cpLoss }) });
    replay.move({ from: mover.from, to: mover.to, promotion: mover.promotion || undefined });
    onMoveAnalyzed?.(i, history.length, results[i]);
  }
  return results;
}

const GAME_RATING_ANCHORS: ReadonlyArray<readonly [number, number]> = [
  [15, 100],
  [25, 150],
  [35, 200],
  [45, 300],
  [55, 500],
  [65, 800],
  [72, 1100],
  [78, 1400],
  [84, 1700],
  [89, 2000],
  [93, 2300],
  [96, 2600],
  [98, 2800],
  [99.5, 3000]
];
const VOLATILITY_WINDOW = 4;
const VOLATILITY_NORMALIZER = 25;

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function stddev(values: number[]): number {
  if (values.length < 2) return 0;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
}

function harmonicMean(values: number[]): number {
  if (!values.length) return 0;
  const safe = values.map(value => Math.max(0.001, value));
  return values.length / safe.reduce((sum, value) => sum + 1 / value, 0);
}

export function computeAccuracyForSide(moves: ReviewMoveMetrics[]): number {
  if (!moves.length) return 0;
  // Book and forced moves are not the player's own decisions, so they do not count toward accuracy.
  // Volatility below still uses every move, because the game's swings include them.
  const judged = moves.filter(move => move.classification !== "book" && move.classification !== "forced");
  const perMove = (judged.length ? judged : moves).map(move => {
    const before = move.index % 2 === 0
      ? (move.whiteChanceBefore ?? 50)
      : (100 - (move.whiteChanceBefore ?? 50));
    const after = move.index % 2 === 0
      ? (move.whiteChanceAfter ?? 50)
      : (100 - (move.whiteChanceAfter ?? 50));
    const loss = Math.max(0, before - after);
    // Exponential CAPS accuracy formula: steep penalty on big drops
    return clamp(103.1668 * Math.exp(-0.065 * loss) - 3.1669, 0, 100);
  });
  const winAfter = moves.map(move => move.index % 2 === 0
    ? (move.whiteChanceAfter ?? 50)
    : (100 - (move.whiteChanceAfter ?? 50)));
  const windowStds: number[] = [];
  for (let i = 0; i < winAfter.length; i++) {
    windowStds.push(stddev(winAfter.slice(Math.max(0, i - (VOLATILITY_WINDOW - 1)), i + 1)));
  }
  const avgStd = windowStds.reduce((sum, value) => sum + value, 0) / Math.max(1, windowStds.length);
  const weight = clamp(avgStd / VOLATILITY_NORMALIZER, 0, 1);
  const mean = perMove.reduce((sum, value) => sum + value, 0) / perMove.length;
  const harmonic = harmonicMean(perMove);
  return Math.round((weight * harmonic + (1 - weight) * mean) * 10) / 10;
}

export function computeGameRating(accuracy: number): number {
  if (accuracy <= GAME_RATING_ANCHORS[0][0]) return Math.round(GAME_RATING_ANCHORS[0][1]);
  for (let i = 1; i < GAME_RATING_ANCHORS.length; i++) {
    const [x1, y1] = GAME_RATING_ANCHORS[i - 1];
    const [x2, y2] = GAME_RATING_ANCHORS[i];
    if (accuracy <= x2) {
      const t = (accuracy - x1) / (x2 - x1);
      return Math.round(y1 + t * (y2 - y1));
    }
  }
  const n = GAME_RATING_ANCHORS.length;
  const [x1, y1] = GAME_RATING_ANCHORS[n - 2];
  const [x2, y2] = GAME_RATING_ANCHORS[n - 1];
  return Math.round(y2 + ((accuracy - x2) / (x2 - x1)) * (y2 - y1));
}

export function computeReviewSummary(moves: ReviewMoveMetrics[]) {
  const counts: { white: Record<string, number>; black: Record<string, number> } = { white: {}, black: {} };
  for (const move of moves) {
    const side = move.index % 2 === 0 ? "white" : "black";
    const classification = move.classification || "good";
    counts[side][classification] = (counts[side][classification] || 0) + 1;
  }
  const whiteMoves = moves.filter(move => move.index % 2 === 0);
  const blackMoves = moves.filter(move => move.index % 2 === 1);
  const whiteAcc = computeAccuracyForSide(whiteMoves);
  const blackAcc = computeAccuracyForSide(blackMoves);
  // ACPL fields exist only for analyses that carry per-move cpLoss; older analyses keep the exact previous shape.
  const whiteAcpl = averageCentipawnLoss(whiteMoves);
  const blackAcpl = averageCentipawnLoss(blackMoves);
  return {
    counts,
    whiteAcc,
    blackAcc,
    whiteRating: computeGameRating(whiteAcc),
    blackRating: computeGameRating(blackAcc),
    ...(whiteAcpl === null ? {} : { whiteAcpl }),
    ...(blackAcpl === null ? {} : { blackAcpl })
  };
}
