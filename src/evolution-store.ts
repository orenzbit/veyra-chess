// Per-user Evolution State Store: connects confirmed DNA scans -> personal learning bot
// (candidate/active/past) + hybrid personal course mistakes + 5-game follow-up tracker
// + daily micro-loop + cross-device sync + offline queue.
// Pure MIT TypeScript; zero external deps; safe to import in Node tests.

import {
  buildVersionedPlayerBot,
  checkVersionQualityGate,
  diffBotSnapshots,
  evaluateSnapshotOnHoldout,
  splitGamesByTimeWindow,
  splitSharedHoldout,
  type AdaptiveBotSnapshot,
  type BotSnapshotDiff,
  type PersonalPgnGame,
  type QualityGateResult,
} from './past-you-bot.js';
import type { DailyMicroLoopState } from './training-modes.js';
import { analyzeCourseGame } from './course-game-analysis.js';
import { courseGamePlayedAt, courseGameSplit, isProtectedCourseGame, normalizeCourseGameSpeed, stableCourseGameId, type CourseGameSpeed, type CourseGameSplit } from './course-game-identity.js';
import { DNA_ANALYSIS_SCHEMA_VERSION, DNA_ENGINE_VERSION } from './chess-dna.js';

export type WeaknessCategoryId =
  | 'hanging-pieces-tactics'
  | 'endgame-conversion'
  | 'opening-traps-personal'
  | 'clock-tilt-discipline';

export interface PersonalMistakeRecord {
  id: string;
  fen: string;
  bestUci: string;
  playedUci: string;
  playedSan?: string;
  bestSan?: string;
  playerSide: 'white' | 'black';
  kind: 'blunder' | 'miss' | 'mistake' | 'strength';
  weaknessTag: WeaknessCategoryId;
  ply: number;
  dropCp: number;
  gameFingerprint: string;
  gameDate: string;
  sourceLabelHe: string;
  acceptedUci?: string[];
}

export interface CourseGameEvidence {
  id: string;
  playedAt: string;
  speed: CourseGameSpeed;
  split?: CourseGameSplit;
  opportunities: WeaknessCategoryId[];
  errors: WeaknessCategoryId[];
  examples: PersonalMistakeRecord[];
  strengths?: PersonalMistakeRecord[];
}

export interface LessonFollowUpTracker {
  lessonId: string;
  courseId: string;
  weaknessTag: WeaknessCategoryId;
  speed?: CourseGameSpeed;
  completedAt: string;
  targetGames: number;
  trackedFingerprints: string[];
  cleanGamesCount: number;
  mistakeGamesCount: number;
  /** Immutable lesson baseline and measured post-lesson opportunity rate. */
  baselineOpportunityRate?: number;
  baselineOpportunityCount?: number;
  baselineErrorGameCount?: number;
  baselineOpportunityGames?: number;
  baselineMistakeGames?: number;
  followUpOpportunityRate?: number;
  improvementPp?: number;
  completed?: boolean;
}

export interface InProgressLessonSnapshot {
  courseId: string;
  lessonId: string;
  stage: 'inspect' | 'drills' | 'sparring';
  drillIdx: number;
  savedAt: string;
  lessonTitleHe: string;
  boardFen?: string;
  /** Full pinned lesson payload survives a DNA refresh. */
  lessonSnapshot?: any;
  teacherBotId?: string;
  teacherSnapshot?: any;
  drillSolved?: boolean;
  stats?: { correct: number; mistakes: number };
  sparMoves?: number;
  baselineMaterial?: number;
  courseBotGame?: {
    baseFen: string;
    reachedFen: string;
    turn: 'w' | 'b';
    moves: Array<{ from: string; to: string; promotion?: string | null; san?: string; color?: string }>;
    playerSide: 'white' | 'black';
    teacherId?: string;
    teacherVersion?: string;
    teacherSnapshot?: any;
  };
}

export interface PersonalBotLifecycle {
  versionNumber: number;
  active: AdaptiveBotSnapshot | null;
  past: AdaptiveBotSnapshot | null;
  candidate: AdaptiveBotSnapshot | null;
  blockedCandidate: AdaptiveBotSnapshot | null;
  lastGate: QualityGateResult | null;
  lastDiff: BotSnapshotDiff | null;
  lastScanId: string | null;
  lastScanTimestampMs: number;
  lastScanStatusHe: string;
  processedFingerprints: string[];
  analyzedGamesCount: number;
  buildMs: number;
}

export interface UserEvolutionState {
  schemaVersion: 2;
  userId: string;
  revision: number;
  lastScanTimestampMs: number;
  personalBot: PersonalBotLifecycle;
  /** Compact deduplicated archive of confirmed DNA-scanned games (capped to latest 60 for fast incremental learning). */
  learnedGames: PersonalPgnGame[];
  /** References to the recent working set. The append-only server archive owns the full history. */
  learningGameRefs?: string[];
  activeCandidateAlias?: boolean;
  blockedCandidateAlias?: boolean;
  /** Personal mistakes from analyzed games driving hybrid bot courses. */
  personalMistakes: PersonalMistakeRecord[];
  /** Occurrence counts per weakness category (used to distinguish "חולשה חוזרת" >=2 vs single mistake). */
  weaknessCounts: Record<WeaknessCategoryId, number>;
  /** Preserved across DNA scans so an in-progress lesson is never overwritten mid-way (decision 4א). */
  inProgressLesson: InProgressLessonSnapshot | null;
  /** Lesson completion progress keyed by `${courseId}:${lessonId}`. */
  courseProgress: Record<string, {
    completedAt: string;
    drillsCorrect: number;
    drillsMistakes: number;
    sparringCompleted: boolean;
  }>;
  /** Real 5-game follow-up trackers populated after lesson completions and evaluated on subsequent DNA scans. */
  lessonFollowUps: LessonFollowUpTracker[];
  /** Analyzed course evidence only; raw PGN is never persisted here. */
  courseGames?: CourseGameEvidence[];
  /** Per-user daily micro-loop state. */
  microLoop: DailyMicroLoopState;
  updatedAt: string;
}

export interface DnaIngestionInput {
  scanId: string;
  scanTimestampMs: number;
  source?: { provider?: string; username?: string };
  analyzedGames: PersonalPgnGame[];
  dnaReport?: any;
  extraMistakes?: Array<{
    id?: string;
    fen: string;
    best: string;
    played: string;
    kind: 'blunder' | 'miss' | 'mistake';
    gameDate?: string;
    gameFingerprint?: string;
  }>;
  /** Collect further DNA evidence without replacing the active bot before the monthly update. */
  deferBotUpdate?: boolean;
  /** Optional deterministic override for testing a forced gate rejection without mutating production math. */
  forceCandidateSnapshot?: AdaptiveBotSnapshot | null;
}

export interface DnaIngestionOutcome {
  status: 'updated' | 'blocked_by_gate' | 'no_new_games' | 'ignored_out_of_order' | 'insufficient_games' | 'collected_for_month';
  state: UserEvolutionState;
  newGamesCount: number;
  gate: QualityGateResult | null;
  diff: BotSnapshotDiff | null;
  messageHe: string;
  shouldPublishPublicOren: boolean;
}

export const EVOLUTION_STATE_KEY_PREFIX = 'veyra_evolution_state_v2:';
export const EVOLUTION_OUTBOX_KEY_PREFIX = 'veyra_evolution_outbox_v2:';

export function createEmptyEvolutionState(userId: string): UserEvolutionState {
  return {
    schemaVersion: 2,
    userId,
    revision: 0,
    lastScanTimestampMs: 0,
    personalBot: {
      versionNumber: 0,
      active: null,
      past: null,
      candidate: null,
      blockedCandidate: null,
      lastGate: null,
      lastDiff: null,
      lastScanId: null,
      lastScanTimestampMs: 0,
      lastScanStatusHe: '',
      processedFingerprints: [],
      analyzedGamesCount: 0,
      buildMs: 0,
    },
    learnedGames: [],
    personalMistakes: [],
    weaknessCounts: {
      'hanging-pieces-tactics': 0,
      'endgame-conversion': 0,
      'opening-traps-personal': 0,
      'clock-tilt-discipline': 0,
    },
    inProgressLesson: null,
    courseProgress: {},
    lessonFollowUps: [],
    courseGames: [],
    microLoop: { byDate: {} },
    updatedAt: new Date().toISOString(),
  };
}

const WEAKNESS_CATEGORY_IDS = new Set<WeaknessCategoryId>([
  'hanging-pieces-tactics',
  'endgame-conversion',
  'opening-traps-personal',
  'clock-tilt-discipline',
]);

function isWeaknessCategoryId(value: unknown): value is WeaknessCategoryId {
  return typeof value === 'string' && WEAKNESS_CATEGORY_IDS.has(value as WeaknessCategoryId);
}

/** Older local snapshots may contain partial course records from an earlier build. */
function normalizeCourseGameEvidence(value: unknown): CourseGameEvidence | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Record<string, any>;
  const id = String(row.id || '').trim();
  const playedAt = typeof row.playedAt === 'string' ? row.playedAt : '';
  const speed = normalizeCourseGameSpeed(row.speed);
  if (!id || !Number.isFinite(Date.parse(playedAt)) || !speed) return null;

  const records = (items: unknown): PersonalMistakeRecord[] =>
    Array.isArray(items)
      ? items.filter((item): item is PersonalMistakeRecord => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
      : [];

  return {
    ...row,
    id,
    playedAt,
    speed,
    split: row.split === 'train' || row.split === 'validation' || row.split === 'final' ? row.split : undefined,
    opportunities: Array.isArray(row.opportunities) ? row.opportunities.filter(isWeaknessCategoryId) : [],
    errors: Array.isArray(row.errors) ? row.errors.filter(isWeaknessCategoryId) : [],
    examples: records(row.examples),
    strengths: records(row.strengths),
  } as CourseGameEvidence;
}

function normalizeLessonFollowUpTracker(value: unknown): LessonFollowUpTracker | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const row = value as Partial<LessonFollowUpTracker>;
  const courseId = typeof row.courseId === 'string' ? row.courseId.trim() : '';
  const lessonId = typeof row.lessonId === 'string' ? row.lessonId.trim() : '';
  const completedAt = typeof row.completedAt === 'string' && Number.isFinite(Date.parse(row.completedAt))
    ? row.completedAt
    : '';
  if (!courseId || !lessonId || !completedAt || !isWeaknessCategoryId(row.weaknessTag)) return null;

  const targetGames = Number(row.targetGames);
  const cleanGamesCount = Number(row.cleanGamesCount);
  const mistakeGamesCount = Number(row.mistakeGamesCount);
  return {
    ...row,
    courseId,
    lessonId,
    weaknessTag: row.weaknessTag,
    completedAt,
    targetGames: Number.isInteger(targetGames) && targetGames > 0 ? targetGames : 10,
    trackedFingerprints: Array.isArray(row.trackedFingerprints)
      ? row.trackedFingerprints.filter((item): item is string => typeof item === 'string')
      : [],
    cleanGamesCount: Number.isFinite(cleanGamesCount) ? Math.max(0, Math.floor(cleanGamesCount)) : 0,
    mistakeGamesCount: Number.isFinite(mistakeGamesCount) ? Math.max(0, Math.floor(mistakeGamesCount)) : 0,
  } as LessonFollowUpTracker;
}

/** Rebuild required containers while preserving valid user progress and unknown forward-compatible fields. */
function normalizeEvolutionStateSnapshot(value: unknown, userId: string): UserEvolutionState {
  const base = createEmptyEvolutionState(userId);
  const raw = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, any>
    : {};
  const rawBot = raw.personalBot && typeof raw.personalBot === 'object' && !Array.isArray(raw.personalBot)
    ? raw.personalBot
    : {};
  const rawMicro = raw.microLoop && typeof raw.microLoop === 'object' && !Array.isArray(raw.microLoop)
    ? raw.microLoop
    : {};
  const rawByDate = rawMicro.byDate && typeof rawMicro.byDate === 'object' && !Array.isArray(rawMicro.byDate)
    ? rawMicro.byDate
    : {};
  const byDate = Object.fromEntries(
    Object.entries(rawByDate).map(([day, entry]) => [
      day,
      entry && typeof entry === 'object' && !Array.isArray(entry) ? entry : {},
    ])
  );
  const rawWeaknessCounts = raw.weaknessCounts && typeof raw.weaknessCounts === 'object' && !Array.isArray(raw.weaknessCounts)
    ? raw.weaknessCounts
    : {};
  const rawCourseProgress = raw.courseProgress && typeof raw.courseProgress === 'object' && !Array.isArray(raw.courseProgress)
    ? raw.courseProgress
    : {};
  const revision = Number(raw.revision);
  const lastScanTimestampMs = Number(raw.lastScanTimestampMs);

  return {
    ...base,
    ...raw,
    schemaVersion: 2,
    userId,
    revision: Number.isFinite(revision) ? Math.max(0, Math.floor(revision)) : base.revision,
    lastScanTimestampMs: Number.isFinite(lastScanTimestampMs) ? Math.max(0, lastScanTimestampMs) : 0,
    personalBot: {
      ...base.personalBot,
      ...rawBot,
      processedFingerprints: Array.isArray(rawBot.processedFingerprints)
        ? rawBot.processedFingerprints.filter((item: unknown): item is string => typeof item === 'string')
        : [],
    },
    learnedGames: Array.isArray(raw.learnedGames)
      ? raw.learnedGames.filter((item: unknown) => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
      : [],
    personalMistakes: Array.isArray(raw.personalMistakes)
      ? raw.personalMistakes.filter((item: unknown) => Boolean(item) && typeof item === 'object' && !Array.isArray(item))
      : [],
    weaknessCounts: { ...base.weaknessCounts, ...rawWeaknessCounts },
    inProgressLesson: raw.inProgressLesson && typeof raw.inProgressLesson === 'object' && !Array.isArray(raw.inProgressLesson)
      ? raw.inProgressLesson
      : null,
    courseProgress: rawCourseProgress,
    lessonFollowUps: (Array.isArray(raw.lessonFollowUps) ? raw.lessonFollowUps : [])
      .map(normalizeLessonFollowUpTracker)
      .filter((item): item is LessonFollowUpTracker => item !== null),
    courseGames: (Array.isArray(raw.courseGames) ? raw.courseGames : [])
      .map(normalizeCourseGameEvidence)
      .filter((item): item is CourseGameEvidence => item !== null),
    microLoop: { ...base.microLoop, ...rawMicro, byDate },
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : base.updatedAt,
  };
}

function stableGameFingerprint(g: PersonalPgnGame): string {
  if (g.fingerprint && String(g.fingerprint).trim()) return String(g.fingerprint).trim();
  if (g.id && String(g.id).trim()) return `id:${String(g.id).trim()}`;
  const raw = String(g.pgn || '').replace(/\s+/g, ' ').trim();
  let h = 2166136261;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `pgn:${(h >>> 0).toString(16)}`;
}

function classifyWeaknessFromContext(ply: number, fen: string, clockSec: number | null): WeaknessCategoryId {
  if (clockSec != null && clockSec < 45) return 'clock-tilt-discipline';
  if (ply <= 14) return 'opening-traps-personal';
  const boardPart = String(fen || '').split(' ')[0] || '';
  const nonKingPieces = (boardPart.match(/[qrbnQRBN]/g) || []).length;
  if (ply >= 46 || nonKingPieces <= 6) return 'endgame-conversion';
  return 'hanging-pieces-tactics';
}

/** Extracts real, legal mistake positions from confirmed analyzed DNA games. */
export function extractPersonalMistakesFromGames(
  games: PersonalPgnGame[],
  ChessCtor: any
): PersonalMistakeRecord[] {
  const out: PersonalMistakeRecord[] = [];
  const seen = new Set<string>();

  for (const g of games || []) {
    if (!g?.pgn || !ChessCtor) continue;
    const fp = stableGameFingerprint(g);
    const side: 'white' | 'black' = g.playerColor === 'black' ? 'black' : 'white';
    const sideChar = side === 'black' ? 'b' : 'w';
    const gameDate = g.date || (g.playedAt ? String(g.playedAt).slice(0, 10) : 'משחק אחרון');

    let hist: any[] = [];
    try {
      const c = new ChessCtor();
      if (typeof c.loadPgn === 'function') c.loadPgn(g.pgn);
      else if (typeof c.load_pgn === 'function') c.load_pgn(g.pgn);
      hist = c.history({ verbose: true }) || [];
    } catch {
      continue;
    }
    if (hist.length < 4) continue;

    // Replay to capture FEN before every ply
    const fens: string[] = [];
    const replay = new ChessCtor();
    for (const mv of hist) {
      fens.push(replay.fen());
      try {
        if (!replay.move({ from: mv.from, to: mv.to, promotion: mv.promotion || undefined })) break;
      } catch {
        break;
      }
    }

    const analyzedMoves = g.analysis?.moves;
    if (Array.isArray(analyzedMoves) && analyzedMoves.length > 0) {
      for (const row of analyzedMoves) {
        const idx = Number(row?.index);
        const kind = row?.classification;
        if (!Number.isInteger(idx) || idx < 2 || !fens[idx]) continue;
        if (kind !== 'blunder' && kind !== 'miss' && kind !== 'mistake') continue;
        const mv = hist[idx];
        if (!mv || mv.color !== sideChar) continue;
        const playedUci = `${mv.from}${mv.to}${mv.promotion || ''}`;
        const bestUci = String(row.bestUci || row.best || '').trim();
        if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(bestUci) || bestUci === playedUci) continue;

        // Verify bestUci is legal in fens[idx]
        let bestSan = bestUci;
        try {
          const check = new ChessCtor(fens[idx]);
          const bm = check.move({ from: bestUci.slice(0, 2), to: bestUci.slice(2, 4), promotion: bestUci.slice(4) || undefined });
          if (!bm) continue;
          bestSan = bm.san || bestUci;
        } catch {
          continue;
        }

        const id = `${fp}:${idx}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const clockSec = typeof (row as any).clockSeconds === 'number' ? (row as any).clockSeconds : null;
        out.push({
          id,
          fen: fens[idx],
          bestUci,
          playedUci,
          playedSan: mv.san,
          bestSan,
          playerSide: side,
          kind,
          weaknessTag: classifyWeaknessFromContext(idx, fens[idx], clockSec),
          ply: idx,
          dropCp: Number(row.cpLoss ?? row.cpl ?? row.drop ?? 0),
          gameFingerprint: fp,
          gameDate,
          sourceLabelHe: `מתוך המשחק שלך (${gameDate}, מהלך ${Math.floor(idx / 2) + 1}: שיחקת ${mv.san}, העדיף ${bestSan})`,
        });
      }
    }
  }

  out.sort((a, b) => (b.kind === 'blunder' ? 1 : 0) - (a.kind === 'blunder' ? 1 : 0) || b.dropCp - a.dropCp);
  return out.slice(0, 40);
}

/** Updates 5-game post-lesson follow-up trackers with newly analyzed games. */
export function evaluateLessonFollowUps(
  trackers: LessonFollowUpTracker[],
  newGames: PersonalPgnGame[],
  newMistakes: PersonalMistakeRecord[]
): LessonFollowUpTracker[] {
  if (!Array.isArray(trackers) || !trackers.length || !newGames.length) return trackers || [];
  const mistakeTagsByGame = new Map<string, Set<WeaknessCategoryId>>();
  for (const m of newMistakes) {
    let s = mistakeTagsByGame.get(m.gameFingerprint);
    if (!s) { s = new Set(); mistakeTagsByGame.set(m.gameFingerprint, s); }
    s.add(m.weaknessTag);
  }

  return trackers.map(tr => {
    if (tr.trackedFingerprints.length >= tr.targetGames) return tr;
    const seen = new Set(tr.trackedFingerprints);
    let clean = tr.cleanGamesCount;
    let withMistake = tr.mistakeGamesCount;
    const added: string[] = [];

    for (const g of newGames) {
      if (seen.size + added.length >= tr.targetGames) break;
      const fp = stableGameFingerprint(g);
      if (seen.has(fp)) continue;
      added.push(fp);
      const tags = mistakeTagsByGame.get(fp);
      if (tags && tags.has(tr.weaknessTag)) withMistake += 1;
      else clean += 1;
    }

    if (!added.length) return tr;
    return {
      ...tr,
      trackedFingerprints: [...tr.trackedFingerprints, ...added],
      cleanGamesCount: clean,
      mistakeGamesCount: withMistake,
    };
  });
}

/** Evaluate from the durable analyzed-game evidence, in played order.  A game is
 * consumed even when it has no opportunity: this prevents selecting only
 * convenient games and makes late imports deterministic. */
export function evaluateCourseGameFollowUps(
  trackers: LessonFollowUpTracker[],
  courseGames: CourseGameEvidence[]
): LessonFollowUpTracker[] {
  const safeTrackers = (Array.isArray(trackers) ? trackers : [])
    .map(normalizeLessonFollowUpTracker)
    .filter((item): item is LessonFollowUpTracker => item !== null);
  const safeGames = (Array.isArray(courseGames) ? courseGames : [])
    .map(normalizeCourseGameEvidence)
    .filter((item): item is CourseGameEvidence => item !== null);

  return safeTrackers.map(tr => {
    const eligible = safeGames
      .filter(g => !tr.speed || g.speed === tr.speed)
      .filter(g => Date.parse(g.playedAt) > Date.parse(tr.completedAt))
      // The target is ten actual opportunities, not ten arbitrary games.
      .filter(g => g.opportunities.includes(tr.weaknessTag))
      .sort((a, b) => Date.parse(a.playedAt) - Date.parse(b.playedAt) || a.id.localeCompare(b.id));
    const selected = eligible.slice(0, tr.targetGames || 10);
    const tag = tr.weaknessTag;
    const hasError = (game: CourseGameEvidence) => Array.isArray(game.errors) && game.errors.includes(tag);
    const followRate = selected.length ? selected.filter(hasError).length / selected.length : 0;
    const baselineKnown = Number.isFinite(tr.baselineMistakeGames) && Number.isFinite(tr.baselineOpportunityGames) && (tr.baselineOpportunityGames || 0) > 0;
    const baselineRate = baselineKnown ? (tr.baselineMistakeGames! / tr.baselineOpportunityGames!) : tr.baselineOpportunityRate;
    const improvement = baselineRate == null ? undefined : (baselineRate - followRate) * 100;
    const fps = selected.map(g => g.id);
    return {
      ...tr,
      trackedFingerprints: fps,
      cleanGamesCount: selected.filter(g => !hasError(g)).length,
      mistakeGamesCount: selected.filter(hasError).length,
      ...(baselineRate == null ? {} : { baselineOpportunityRate: baselineRate }),
      followUpOpportunityRate: followRate,
      ...(improvement == null ? {} : { improvementPp: improvement }),
      completed: selected.length >= (tr.targetGames || 10),
    };
  });
}

function compactGameForStorage(g: PersonalPgnGame): PersonalPgnGame {
  return {
    id: g.id,
    fingerprint: stableGameFingerprint(g),
    pgn: g.pgn,
    date: g.date,
    playedAt: g.playedAt,
    playerColor: g.playerColor,
    result: g.result,
    userRating: g.userRating ?? null,
    timeClass: g.timeClass,
    source: g.source,
    analysis: g.analysis ? { summary: g.analysis.summary } : undefined,
  };
}

/** Update course evidence without rebuilding or publishing a playable bot. */
export function recordCourseScan(state: UserEvolutionState, games: PersonalPgnGame[], ChessCtor: any): UserEvolutionState {
  const safeState = normalizeEvolutionStateSnapshot(state, state.userId);
  const byId = new Map((safeState.courseGames || []).map(game => [game.id, game]));
  for (const game of Array.isArray(games) ? games : []) {
    if (!game || typeof game !== 'object') continue;
    const id = stableCourseGameId(game);
    const speed = normalizeCourseGameSpeed(game.timeClass);
    const playedAt = courseGamePlayedAt(game);
    if (!speed || !playedAt || !game.analysis?.moves?.length || courseGameSplit(game) !== 'train') continue;
    try {
      const evidence = analyzeCourseGame({ ...game, fingerprint: id }, ChessCtor);
      byId.set(id, { id, playedAt, speed, split: 'train', ...evidence });
    } catch (error) {
      // One malformed PGN/analysis row must not abort the whole DNA report or React render.
      console.warn('Veyra skipped invalid course evidence', error);
    }
  }
  const courseGames = [...byId.values()].sort((a,b) => b.playedAt.localeCompare(a.playedAt) || a.id.localeCompare(b.id));
  const speeds = new Map<string, number>();
  const examples = new Map<string, number>();
  for (let i = 0; i < courseGames.length; i++) {
    const game = courseGames[i];
    const count = (speeds.get(game.speed) || 0) + 1;
    speeds.set(game.speed, count);
    // Historic evidence needs topic flags and dates only. Keep distinct recent
    // boards for instruction, bounding private sync payloads.
    const keep = (m: PersonalMistakeRecord) => {
      if (!m || typeof m !== 'object') return false;
      const key = [game.speed, m.kind === 'strength' ? 'strength' : 'mistake', m.weaknessTag].join('/');
      const n = (examples.get(key) || 0) + 1;
      examples.set(key, n);
      return count <= 30 && n <= 4;
    };
    const gameExamples = Array.isArray(game.examples) ? game.examples : [];
    const gameStrengths = Array.isArray(game.strengths) ? game.strengths : [];
    courseGames[i] = { ...game, examples: gameExamples.filter(keep), strengths: gameStrengths.filter(keep) };
  }
  return { ...safeState, courseGames, lessonFollowUps: evaluateCourseGameFollowUps(safeState.lessonFollowUps,courseGames),
    updatedAt: new Date().toISOString(), revision: safeState.revision + 1 };
}

function sanitizeEvolutionState(state: UserEvolutionState): UserEvolutionState {
  // Normalize older/partial snapshots before applying the protected-game denylist.
  const normalized = normalizeEvolutionStateSnapshot(state, state.userId);
  const learnedGames = normalized.learnedGames.filter(g => !isProtectedCourseGame(g));
  const courseGames = normalized.courseGames.filter(g => !isProtectedCourseGame({ id: g.id, pgn: '' } as PersonalPgnGame));
  return { ...normalized, learnedGames, courseGames };
}

function mergeGamesAndMistakes(prev: UserEvolutionState, newGames: PersonalPgnGame[], extraMistakes: DnaIngestionInput['extraMistakes'], ChessCtor: any) {
  const combinedMap = new Map<string, PersonalPgnGame>();
  for (const g of prev.learnedGames || []) combinedMap.set(stableGameFingerprint(g), g);
  for (const g of newGames) combinedMap.set(stableGameFingerprint(g), compactGameForStorage(g));
  const combinedGames = [...combinedMap.values()].slice(-60);
  const allFingerprints = [...new Set([...(prev.personalBot.processedFingerprints || []), ...newGames.map(g => stableGameFingerprint(g))])];

  const extracted = extractPersonalMistakesFromGames(newGames, ChessCtor);
  // Keep the existing course evidence policy, including holdout isolation and bounded examples.
  const courseGames = recordCourseScan(prev, newGames, ChessCtor).courseGames || [];
  const extraParsed: PersonalMistakeRecord[] = [];
  for (const em of extraMistakes || []) {
    if (!em?.fen || !em?.best || !em?.played) continue;
    const side: 'white' | 'black' = String(em.fen).split(' ')[1] === 'b' ? 'black' : 'white';
    extraParsed.push({
      id: em.id || `extra:${em.fen.slice(0, 20)}:${em.played}`,
      fen: em.fen, bestUci: em.best, playedUci: em.played, playerSide: side, kind: em.kind,
      weaknessTag: classifyWeaknessFromContext(18, em.fen, null), ply: 18, dropCp: em.kind === 'blunder' ? 300 : 160,
      gameFingerprint: em.gameFingerprint || 'extra', gameDate: em.gameDate || 'משחק אחרון',
      sourceLabelHe: `מטעות אמיתית במשחק שלך (${em.gameDate || 'משחק אחרון'})`,
    });
  }
  const mistakeMap = new Map<string, PersonalMistakeRecord>();
  for (const m of prev.personalMistakes || []) mistakeMap.set(m.id, m);
  for (const m of [...extracted, ...extraParsed]) mistakeMap.set(m.id, m);
  const mergedMistakes = [...mistakeMap.values()].slice(-60);
  const weaknessCounts: Record<WeaknessCategoryId, number> = {
    'hanging-pieces-tactics': 0, 'endgame-conversion': 0, 'opening-traps-personal': 0, 'clock-tilt-discipline': 0,
  };
  for (const m of mergedMistakes) weaknessCounts[m.weaknessTag] = (weaknessCounts[m.weaknessTag] || 0) + 1;
  const updatedFollowUps = evaluateCourseGameFollowUps(prev.lessonFollowUps, courseGames);
  return { combinedGames, allFingerprints, mergedMistakes, weaknessCounts, updatedFollowUps, courseGames };
}

function buildAndGatePersonalBot(
  prev: UserEvolutionState,
  userId: string,
  input: DnaIngestionInput,
  combinedGames: PersonalPgnGame[],
  allFingerprints: string[],
  ChessCtor: any
) {
  const t0 = Date.now();
  const { trainGames, holdoutGames } = splitSharedHoldout(combinedGames, 0.2);
  const nextVersionNum = (prev.personalBot.versionNumber || 0) + 1;
  const candidateVersion = `v${nextVersionNum}`;

  const candidateSnapshot: AdaptiveBotSnapshot = input.forceCandidateSnapshot
    ? { ...input.forceCandidateSnapshot, version: candidateVersion, ownerUserId: userId }
    : buildVersionedPlayerBot(trainGames, {
        id: `personal-bot-${userId.slice(0, 8)}-${candidateVersion}`,
        name: 'הבוט הלומד שלך', version: candidateVersion, eraTag: 'current', halfLifeDays: 21,
        explicitHoldoutGames: holdoutGames, ownerUserId: userId,
        sourceLabelHe: `עודכן מסקירת DNA (${allFingerprints.length} משחקים · נבדק על ${holdoutGames.length} משחקי Holdout עיוורים)`,
        ChessCtor,
      });

  const prevActive = prev.personalBot.active;
  const prevActiveEval = prevActive
    ? {
        version: prevActive.version,
        holdout: input.forceCandidateSnapshot
          ? prevActive.holdout
          : evaluateSnapshotOnHoldout(prevActive, holdoutGames, ChessCtor, prevActive.holdout.trainingGames, 0.2),
      }
    : null;

  const gate = checkVersionQualityGate(candidateSnapshot, prevActiveEval);
  if (!candidateSnapshot.styleProfile.games || !Object.keys(candidateSnapshot.positionBook).length || !candidateSnapshot.holdout.positionsTested) {
    gate.approved = false;
    gate.reasonHe = 'אין די משחקים חוקיים ועמדות בדיקה לבניית גרסת בוט מאומתת.';
  }
  const { past: pastSlice } = splitGamesByTimeWindow(trainGames, { cutoffDays: 30 });
  const pastSnapshot: AdaptiveBotSnapshot | null = pastSlice.length >= 1
    ? buildVersionedPlayerBot(pastSlice, {
        id: `past-you-${userId.slice(0, 8)}`, name: 'אתה מלפני חודש',
        version: prev.personalBot.past?.version || 'v1-past', eraTag: 'past', halfLifeDays: 120,
        explicitHoldoutGames: holdoutGames, ownerUserId: userId,
        sourceLabelHe: `גרסת עבר היסטורית (${pastSlice.length} משחקים קודמים · נבדק על אותו Holdout)`,
        ChessCtor,
      })
    : prev.personalBot.past;

  return { nextVersionNum, candidateSnapshot, prevActive, gate, pastSnapshot, buildMs: Math.max(0, Date.now() - t0) };
}

function isPlayableLearningGame(game: PersonalPgnGame, ChessCtor: any): boolean {
  if (!['white', 'black'].includes(String(game.playerColor)) || /^\[FEN\s/m.test(game.pgn)) return false;
  try {
    const board = new ChessCtor();
    if (typeof board.loadPgn === 'function') board.loadPgn(game.pgn);
    else if (typeof board.load_pgn === 'function') board.load_pgn(game.pgn);
    else return false;
    return (board.history({ verbose: true }) || []).length >= 4;
  } catch { return false; }
}

/**
 * Core DNA -> Learning Bot -> Courses ingestion pipeline.
 * Out-of-order scans never overwrite newer versions; 0 new games is a no-op; blocked candidates never replace active.
 */
export function ingestDnaScanIntoEvolutionState(
  prevInput: UserEvolutionState | null | undefined,
  userId: string,
  input: DnaIngestionInput,
  ChessCtor: any
): DnaIngestionOutcome {
  const prev = prevInput && prevInput.userId === userId ? sanitizeEvolutionState(prevInput) : createEmptyEvolutionState(userId);
  const nowIso = new Date().toISOString();

  if (prev.lastScanTimestampMs > 0 && input.scanTimestampMs < prev.lastScanTimestampMs) {
    return {
      status: 'ignored_out_of_order', state: prev, newGamesCount: 0,
      gate: prev.personalBot.lastGate, diff: prev.personalBot.lastDiff,
      messageHe: 'סקירה ישנה יותר הסתיימה מאוחר יותר — נשמרה הגרסה העדכנית יותר בלי דריסה.',
      shouldPublishPublicOren: false,
    };
  }

  const existingFpSet = new Set(prev.personalBot.processedFingerprints || []);
  const newGames: PersonalPgnGame[] = [];
  const seenInBatch = new Set<string>();
  for (const g of (input.analyzedGames || [])) {
    if (!g?.pgn || g.pgn.trim().length <= 10 || g.source === 'demo' || isProtectedCourseGame(g)) continue;
    const fp = stableGameFingerprint(g);
    if (existingFpSet.has(fp) || seenInBatch.has(fp) || !isPlayableLearningGame(g, ChessCtor)) continue;
    seenInBatch.add(fp);
    newGames.push({ ...g, fingerprint: fp });
  }

  if (newGames.length === 0 && !input.forceCandidateSnapshot) {
    const msg = 'אין משחקים חדשים מאז העדכון האחרון — הבוט הפעיל נשמר ללא שינוי.';
    return {
      status: 'no_new_games',
      state: { ...prev, personalBot: { ...prev.personalBot, lastScanId: input.scanId, lastScanStatusHe: msg }, updatedAt: nowIso },
      newGamesCount: 0, gate: prev.personalBot.lastGate, diff: prev.personalBot.lastDiff,
      messageHe: msg, shouldPublishPublicOren: false,
    };
  }

  const { combinedGames, allFingerprints, mergedMistakes, weaknessCounts, updatedFollowUps, courseGames } =
    mergeGamesAndMistakes(prev, newGames, input.extraMistakes, ChessCtor);

  if (combinedGames.length < 2 && !input.forceCandidateSnapshot) {
    const msg = 'נשמר משחק אחד (נדרשים לפחות 2 משחקים לבניית הבוט האישי; טעויות מהמשחק כבר זמינות לתרגול בקורסים).';
    const nextState: UserEvolutionState = {
      ...prev, revision: prev.revision + 1, lastScanTimestampMs: input.scanTimestampMs,
      learnedGames: combinedGames, personalMistakes: mergedMistakes, weaknessCounts, lessonFollowUps: updatedFollowUps, courseGames,
      personalBot: { ...prev.personalBot, lastScanId: input.scanId, lastScanTimestampMs: input.scanTimestampMs, processedFingerprints: allFingerprints, analyzedGamesCount: allFingerprints.length, lastScanStatusHe: msg },
      updatedAt: nowIso,
    };
    return { status: 'insufficient_games', state: nextState, newGamesCount: newGames.length, gate: prev.personalBot.lastGate, diff: prev.personalBot.lastDiff, messageHe: msg, shouldPublishPublicOren: false };
  }

  if (input.deferBotUpdate && prev.personalBot.active && !input.forceCandidateSnapshot) {
    const msg = 'המשחקים החדשים נשמרו ללמידה החודשית. גרסת הבוט הפעילה לא השתנתה.';
    return {
      status: 'collected_for_month',
      state: {
        ...prev, revision: prev.revision + 1, lastScanTimestampMs: input.scanTimestampMs,
        learnedGames: combinedGames, personalMistakes: mergedMistakes, weaknessCounts,
        lessonFollowUps: updatedFollowUps, courseGames, updatedAt: nowIso,
        personalBot: { ...prev.personalBot, lastScanId: input.scanId, lastScanTimestampMs: input.scanTimestampMs,
          processedFingerprints: allFingerprints, analyzedGamesCount: allFingerprints.length, lastScanStatusHe: msg },
      },
      newGamesCount: newGames.length, gate: prev.personalBot.lastGate, diff: prev.personalBot.lastDiff,
      messageHe: msg, shouldPublishPublicOren: false,
    };
  }

  const { nextVersionNum, candidateSnapshot, prevActive, gate, pastSnapshot, buildMs } =
    buildAndGatePersonalBot(prev, userId, input, combinedGames, allFingerprints, ChessCtor);

  const sharedBase = {
    ...prev, revision: prev.revision + 1, lastScanTimestampMs: input.scanTimestampMs,
    learnedGames: combinedGames, personalMistakes: mergedMistakes, weaknessCounts,
    lessonFollowUps: updatedFollowUps, courseGames, inProgressLesson: prev.inProgressLesson, updatedAt: nowIso,
  };

  if (gate.approved) {
    const diff = diffBotSnapshots(prevActive, candidateSnapshot, newGames.length, gate);
    return {
      status: 'updated',
      state: {
        ...sharedBase,
        personalBot: {
          versionNumber: nextVersionNum, active: candidateSnapshot, past: pastSnapshot, candidate: candidateSnapshot,
          blockedCandidate: null, lastGate: gate, lastDiff: diff, lastScanId: input.scanId,
          lastScanTimestampMs: input.scanTimestampMs, lastScanStatusHe: gate.reasonHe,
          processedFingerprints: allFingerprints, analyzedGamesCount: allFingerprints.length, buildMs,
        },
      },
      newGamesCount: newGames.length, gate, diff, messageHe: gate.reasonHe, shouldPublishPublicOren: true,
    };
  }

  return {
    status: 'blocked_by_gate',
    state: {
      ...sharedBase,
      personalBot: {
        ...prev.personalBot, active: prevActive, past: pastSnapshot, candidate: candidateSnapshot,
        blockedCandidate: candidateSnapshot, lastGate: gate, lastScanId: input.scanId,
        lastScanTimestampMs: input.scanTimestampMs, lastScanStatusHe: gate.reasonHe,
        processedFingerprints: allFingerprints, analyzedGamesCount: allFingerprints.length, buildMs,
      },
    },
    newGamesCount: newGames.length, gate, diff: prev.personalBot.lastDiff, messageHe: gate.reasonHe, shouldPublishPublicOren: false,
  };
}

// --- Per-User Local Persistence + Idempotent Offline Sync Queue (5א) ---

export function loadLocalEvolutionState(userId: string | null | undefined): UserEvolutionState | null {
  if (!userId) return null;
  try {
    const raw = (globalThis as any).localStorage?.getItem(EVOLUTION_STATE_KEY_PREFIX + userId);
    if (!raw) return createEmptyEvolutionState(userId);
    const parsed = JSON.parse(raw);
    if (parsed && parsed.schemaVersion === 2 && parsed.userId === userId) {
      return normalizeEvolutionStateSnapshot(parsed, userId);
    }
  } catch {}
  return createEmptyEvolutionState(userId);
}

export function saveLocalEvolutionState(state: UserEvolutionState): void {
  if (!state?.userId) return;
  try {
    (globalThis as any).localStorage?.setItem(EVOLUTION_STATE_KEY_PREFIX + state.userId, JSON.stringify(state));
  } catch {}
}

export interface OfflineSyncJob {
  id: string;
  userId: string;
  queuedAt: string;
  revision: number;
  state: UserEvolutionState;
}

export function enqueueOfflineEvolutionSync(state: UserEvolutionState): void {
  if (!state?.userId) return;
  try {
    const key = EVOLUTION_OUTBOX_KEY_PREFIX + state.userId;
    const job: OfflineSyncJob = {
      id: `sync-${state.userId}-${state.revision}`,
      userId: state.userId,
      queuedAt: new Date().toISOString(),
      revision: state.revision,
      state,
    };
    // Latest full state supersedes older queued snapshots idempotently
    (globalThis as any).localStorage?.setItem(key, JSON.stringify(job));
  } catch {}
}

export function readOfflineEvolutionJob(userId: string | null | undefined): OfflineSyncJob | null {
  if (!userId) return null;
  try {
    const raw = (globalThis as any).localStorage?.getItem(EVOLUTION_OUTBOX_KEY_PREFIX + userId);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearOfflineEvolutionJob(userId: string | null | undefined): void {
  if (!userId) return;
  try {
    (globalThis as any).localStorage?.removeItem(EVOLUTION_OUTBOX_KEY_PREFIX + userId);
  } catch {}
}

/** Merges server state and local state deterministically (higher revision / newer scan wins, preserving local offline progress). */
export function mergeEvolutionStates(local: UserEvolutionState | null, server: UserEvolutionState | null, userId: string): UserEvolutionState {
  if (local?.userId !== userId) local = null;
  else if (local) local = normalizeEvolutionStateSnapshot(local, userId);
  if (server?.userId !== userId) server = null;
  else if (server) server = normalizeEvolutionStateSnapshot(server, userId);
  if (!local && !server) return createEmptyEvolutionState(userId);
  if (!server) return local!;
  if (!local) return server;
  const base = (local.revision || 0) > (server.revision || 0) || (local.lastScanTimestampMs || 0) > (server.lastScanTimestampMs || 0)
    ? local
    : server;
  const other = base === local ? server : local;

  // Union completed course progress & daily micro-loop days so offline progress never vanishes on reconnect
  const mergedCourses = { ...(other.courseProgress || {}), ...(base.courseProgress || {}) };
  const mergedMicroByDate: Record<string, any> = { ...(other.microLoop?.byDate || {}) };
  for (const [day, entry] of Object.entries(base.microLoop?.byDate || {})) {
    const prevDay = mergedMicroByDate[day] || {};
    mergedMicroByDate[day] = {
      'blunder-rewind': Boolean(prevDay['blunder-rewind'] || (entry as any)['blunder-rewind']),
      'course-step': Boolean(prevDay['course-step'] || (entry as any)['course-step']),
      'endgame-drill': Boolean(prevDay['endgame-drill'] || (entry as any)['endgame-drill']),
    };
  }
  const followUpMap = new Map<string, LessonFollowUpTracker>();
  for (const fu of [...(other.lessonFollowUps || []), ...(base.lessonFollowUps || [])]) {
    const ex = followUpMap.get(`${fu.courseId}:${fu.lessonId}`);
    if (!ex || fu.trackedFingerprints.length >= ex.trackedFingerprints.length) {
      followUpMap.set(`${fu.courseId}:${fu.lessonId}`, fu);
    }
  }
  const courseGameMap = new Map<string, CourseGameEvidence>();
  for (const game of [...(other.courseGames || []), ...(base.courseGames || [])]) courseGameMap.set(game.id, game);
  return {
    ...base,
    courseProgress: mergedCourses,
    microLoop: { byDate: mergedMicroByDate },
    lessonFollowUps: [...followUpMap.values()],
    courseGames: [...courseGameMap.values()].sort((a, b) => Date.parse(a.playedAt) - Date.parse(b.playedAt)),
  };
}

export async function fetchPublicOrenBotFromServer(): Promise<{
  ok: boolean;
  bot: { activeSnapshot?: AdaptiveBotSnapshot | null; pastSnapshot?: AdaptiveBotSnapshot | null; updatedAt?: string | null } | null;
}> {
  try {
    const r = await fetch('/api/evolution-state?action=public-oren', { credentials: 'same-origin' });
    if (!r.ok) return { ok: false, bot: null };
    const data = await r.json();
    return { ok: Boolean(data?.ok), bot: data?.bot || null };
  } catch {
    return { ok: false, bot: null };
  }
}

export async function fetchMyEvolutionStateFromServer(expectedUserId?: string | null): Promise<{
  ok: boolean;
  isOwner: boolean;
  isMonthlyOwner?: boolean;
  state: UserEvolutionState | null;
  revision: number;
}> {
  try {
    const r = await fetch('/api/evolution-state?action=mine', { credentials: 'same-origin' });
    if (!r.ok) return { ok: false, isOwner: false, state: null, revision: 0 };
    const data = await r.json();
    // A late response from the previous signed-in account must never be merged
    // into the newly selected account, even when that response contains null state.
    if (expectedUserId && data?.userId !== expectedUserId) {
      return { ok: false, isOwner: false, state: null, revision: 0 };
    }
    return {
      ok: Boolean(data?.ok),
      isOwner: Boolean(data?.isOwner),
      isMonthlyOwner: data?.isMonthlyOwner === true,
      state: data?.state || null,
      revision: Number(data?.revision || 0),
    };
  } catch {
    return { ok: false, isOwner: false, state: null, revision: 0 };
  }
}

export async function syncEvolutionStateToServer(state: UserEvolutionState): Promise<{ ok: boolean; queuedOffline: boolean; status?: number }> {
  saveLocalEvolutionState(state);
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  if (!isOnline) {
    enqueueOfflineEvolutionSync(state);
    return { ok: false, queuedOffline: true };
  }
  try {
    const r = await fetch('/api/evolution-state', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ action: 'save-mine', state: encodeEvolutionStateForSave(state), revision: state.revision }),
    });
    if (r.ok) {
      clearOfflineEvolutionJob(state.userId);
      return { ok: true, queuedOffline: false, status: r.status };
    }
    if (r.status === 0 || r.status >= 500) enqueueOfflineEvolutionSync(state);
    return { ok: false, queuedOffline: r.status === 0 || r.status >= 500, status: r.status };
  } catch {
    enqueueOfflineEvolutionSync(state);
    return { ok: false, queuedOffline: true };
  }
}

export async function flushOfflineEvolutionQueue(userId: string | null | undefined): Promise<boolean> {
  const job = readOfflineEvolutionJob(userId);
  if (!job?.state) return false;
  const res = await syncEvolutionStateToServer(job.state);
  return res.ok;
}

export async function publishPublicOrenBotToServer(
  activeSnapshot: AdaptiveBotSnapshot,
  pastSnapshot: AdaptiveBotSnapshot | null,
  qualityGate: QualityGateResult
): Promise<{ ok: boolean; status?: number; error?: string }> {
  try {
    const r = await fetch('/api/evolution-state', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        action: 'publish-public-oren',
        activeSnapshot,
        pastSnapshot,
        qualityGate,
      }),
    });
    const data = await r.json().catch(() => ({}));
    return { ok: Boolean(r.ok && data?.ok), status: r.status, error: data?.error };
  } catch (err: any) {
    return { ok: false, error: String(err?.message || 'network_error') };
  }
}

/** Store each eligible game before the state references it. Retrying is idempotent. */
async function archiveConfirmedLearningGames(userId: string, games: PersonalPgnGame[], ChessCtor: any, isCurrentOwner: () => boolean) {
  const unique = new Map<string, PersonalPgnGame>();
  for (const g of games) {
    if (!g?.pgn || g.source === 'demo' || isProtectedCourseGame(g) || !isPlayableLearningGame(g, ChessCtor)) continue;
    const fingerprint = stableGameFingerprint(g);
    unique.set(fingerprint, { ...g, fingerprint });
  }
  let batch: PersonalPgnGame[] = [];
  const body = (items: PersonalPgnGame[]) => JSON.stringify({ action: 'append-learning-games', userId, games: items });
  const flush = async () => {
    if (!batch.length) return;
    if (!isCurrentOwner()) throw Error('evolution_owner_changed');
    const r = await fetch('/api/evolution-state', {method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:body(batch)});
    const ack = await r.json().catch(() => null);
    if (!r.ok || ack?.ok !== true || ack.count !== batch.length) throw Error('learning_archive_not_confirmed');
    batch = [];
  };
  for (const game of unique.values()) {
    if (batch.length >= 20 || new TextEncoder().encode(body([...batch,game])).length > 190 * 1024) await flush();
    if (new TextEncoder().encode(body([game])).length > 1024 * 1024) throw Error('learning_game_too_large');
    batch.push(game);
  }
  await flush();
}

/** Wire representation only. In memory, the UI still receives its original recent-game set and candidate aliases. */
export function encodeEvolutionStateForSave(state: UserEvolutionState): UserEvolutionState {
  if (!Array.isArray(state.learningGameRefs)) return state;
  const bot = { ...state.personalBot };
  const activeAlias = Boolean(bot.active && bot.candidate && JSON.stringify(bot.active) === JSON.stringify(bot.candidate));
  const blockedAlias = Boolean(!activeAlias && bot.blockedCandidate && bot.candidate && JSON.stringify(bot.blockedCandidate) === JSON.stringify(bot.candidate));
  if (activeAlias || blockedAlias) bot.candidate = null;
  return { ...state, learnedGames: [], personalBot: bot, activeCandidateAlias: activeAlias, blockedCandidateAlias: blockedAlias };
}
export type BotBuildStatus = 'bot_building' | 'bot_ready' | 'bot_failed' | 'needs_more_games';

/** Retry model creation from the latest saved report and its archived PGNs; never reruns DNA analysis. */
export async function retryPersonalBotBuildFromSavedReport(params: {
  userId: string;
  isCurrentOwner: () => boolean;
  getCurrentEvolution: () => UserEvolutionState | null;
  isOwnerAccount: boolean;
  ChessCtor: any;
  onStateUpdated: (next: UserEvolutionState) => void;
  onPublicOrenUpdated: (pub: { activeSnapshot: AdaptiveBotSnapshot; pastSnapshot: AdaptiveBotSnapshot | null; updatedAt: string }) => void;
  onBotStatus?: (status: BotBuildStatus) => void;
}): Promise<string> {
  const finish=(status: BotBuildStatus,note: string)=>{params.onBotStatus?.(status);return note;};
  if (!params.isCurrentOwner()) return finish('bot_failed',' · ניסיון חוזר הופסק לאחר החלפת חשבון.');
  params.onBotStatus?.('bot_building');
  try {
    const identityResponse = await fetch('/api/evolution-state?action=mine', { credentials: 'same-origin', cache: 'no-store' });
    const identity = await identityResponse.json().catch(() => null);
    if (!identityResponse.ok || identity?.userId !== params.userId) return finish('bot_failed',' · לא ניתן לאמת את החשבון הפעיל; ניסיון חוזר לא בוצע.');
    const reportResponse = await fetch('/api/chess-dna?action=latest', { credentials: 'same-origin', cache: 'no-store' });
    const reportData = await reportResponse.json().catch(() => null);
    if (!params.isCurrentOwner()) return finish('bot_failed',' · ניסיון חוזר הופסק לאחר החלפת חשבון.');
    if (!reportResponse.ok || !reportData?.ok || reportData?.report?.report_id == null) return finish('bot_failed',' · לא נמצא דוח DNA שמור שאפשר לנסות ממנו מחדש.');
    const report = reportData.report.report_json;
    const fingerprints = [...new Set(['bullet','blitz','rapid'].flatMap(bucket =>
      (Array.isArray(report?.timeControls?.[bucket]?.games) ? report.timeControls[bucket].games : [])
        .map((game: any) => String(game?.fingerprint || '')).filter(Boolean)))];
    if (!fingerprints.length) return finish('bot_failed',' · הדוח השמור אינו כולל מזהי משחק מקוריים; לא ניתן לשחזר ממנו משחקים בלי לבצע סריקה חדשה.');

    const analyzedGames: PersonalPgnGame[] = [];
    const reportGames = new Map<string, any>(['bullet','blitz','rapid'].flatMap(bucket =>
      (Array.isArray(report?.timeControls?.[bucket]?.games) ? report.timeControls[bucket].games : [])
        .map((game: any) => [String(game?.fingerprint || ''), game] as [string, any])));
    for (let i = 0; i < fingerprints.length; i += 50) {
      if (!params.isCurrentOwner()) return finish('bot_failed',' · ניסיון חוזר הופסק לאחר החלפת חשבון.');
      const batch = fingerprints.slice(i, i + 50);
      const url = '/api/evolution-state?action=learning-games&fingerprints=' + encodeURIComponent(batch.join(','));
      const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
      const data = await response.json().catch(() => null);
      if (!response.ok || data?.userId !== params.userId || !Array.isArray(data?.games)) {
        return finish('bot_failed',' · ה-PGN של דוח ה-DNA השמור אינו נגיש; הדוח נשמר והבוט הפעיל לא שונה.');
      }
      const found = new Map<string, PersonalPgnGame>(data.games.map((game: PersonalPgnGame) => [String(game?.fingerprint || ''), game]));
      const missing = batch.filter(ref => !found.get(ref)?.pgn);
      // The DNA cache also retains source PGNs for games saved after this change.
      // Old saved analyses without PGN remain readable but cannot be used for a bot retry.
      if (missing.length) {
        const engine = encodeURIComponent(DNA_ENGINE_VERSION);
        const fallbackUrl = '/api/chess-dna?action=games&fingerprints=' + encodeURIComponent(missing.join(',')) +
          '&engineVersion=' + engine + '&analysisVersion=' + DNA_ANALYSIS_SCHEMA_VERSION;
        const fallbackResponse = await fetch(fallbackUrl, { credentials: 'same-origin', cache: 'no-store' });
        const fallback = await fallbackResponse.json().catch(() => null);
        if (!fallbackResponse.ok || !Array.isArray(fallback?.games)) {
          return finish('bot_failed',' · חלק ממשחקי המקור אינם זמינים בארכיון השמור; הדוח נשמר והבוט הפעיל לא שונה.');
        }
        for (const row of fallback.games) {
          const stored = row?.game_json;
          const pgn = typeof stored?.pgn === 'string' ? stored.pgn : '';
          if (!pgn) continue;
          const summary = reportGames.get(String(row.fingerprint)) || {};
          found.set(String(row.fingerprint), { ...stored, ...summary, fingerprint: String(row.fingerprint), pgn,
            timeClass: stored.timeClass, analysis: stored.analysis, source: stored.source || 'unknown' } as PersonalPgnGame);
        }
      }
      const restored = batch.map(ref => found.get(ref));
      if (restored.some(game => !game?.pgn)) return finish('bot_failed',' · הדוח השמור כולל משחקים ללא PGN מקור (בדוחות ישנים); לא ניתן לבנות מהם בוט בלי לייבא את המשחקים מחדש.');
      analyzedGames.push(...restored as PersonalPgnGame[]);
    }
    if (!params.isCurrentOwner()) return finish('bot_failed',' · ניסיון חוזר הופסק לאחר החלפת חשבון.');
    return applyConfirmedDnaScanUpdate({
      runOwnerId: params.userId, getCurrentEvolution: params.getCurrentEvolution,
      isCurrentOwner: params.isCurrentOwner, reportId: String(reportData.report.report_id), report,
      analyzedGames, scanMistakes: [], isOwnerAccount: params.isOwnerAccount, ChessCtor: params.ChessCtor,
      onStateUpdated: params.onStateUpdated, onPublicOrenUpdated: params.onPublicOrenUpdated, onBotStatus: params.onBotStatus,
    });
  } catch {
    return finish('bot_failed',' · ניסיון יצירת הבוט מהדוח השמור נכשל. הדוח והמשחקים נשמרו; אפשר לנסות שוב.');
  }
}

/** Runs post-DNA-save evolution ingestion, server sync, and owner-only public Oren Bot publish. */
export async function applyConfirmedDnaScanUpdate(params: {
  runOwnerId: string;
  getCurrentEvolution: () => UserEvolutionState | null;
  isCurrentOwner: () => boolean;
  reportId: string;
  report: any;
  analyzedGames: PersonalPgnGame[];
  scanMistakes: any[];
  isOwnerAccount: boolean;
  ChessCtor: any;
  onStateUpdated: (next: UserEvolutionState) => void;
  onPublicOrenUpdated: (pub: { activeSnapshot: AdaptiveBotSnapshot; pastSnapshot: AdaptiveBotSnapshot | null; updatedAt: string }) => void;
  onBotStatus?: (status: BotBuildStatus) => void;
}): Promise<string> {
  const status=(value: BotBuildStatus)=>params.onBotStatus?.(value);
  status('bot_building');
  try {
    const scanTimestampMs = Date.now();
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (!params.isCurrentOwner()) return ' · עדכון הלמידה הופסק לאחר החלפת חשבון.';
      const remote = await fetchMyEvolutionStateFromServer(params.runOwnerId);
      if (!params.isCurrentOwner()) return ' · עדכון הלמידה הופסק לאחר החלפת חשבון.';
      if (!remote.ok) { status('bot_failed'); return ' · דוח ה-DNA נשמר, אך מצב הלמידה בשרת לא נטען. לא הוחלפה גרסת הבוט.'; }
      if (remote.state && remote.state.userId !== params.runOwnerId) throw new Error('evolution_owner_mismatch');
      const local = params.getCurrentEvolution();
      const latestLocal = local?.userId === params.runOwnerId ? local : loadLocalEvolutionState(params.runOwnerId);
      const merged = mergeEvolutionStates(latestLocal, remote.state, params.runOwnerId);
      // Use the committed server model, merging local course activity rather than stale bot snapshots.
      const base = remote.state
        ? { ...merged, ...remote.state, courseProgress: merged.courseProgress, microLoop: merged.microLoop,
            lessonFollowUps: merged.lessonFollowUps, courseGames: merged.courseGames,
            inProgressLesson: (latestLocal?.revision || 0) > remote.revision ? merged.inProgressLesson : remote.state.inProgressLesson,
            revision: remote.revision }
        : { ...merged, revision: remote.revision };
      // Archive current games AND the old inline working set before any reference-only save.
      const legacyGames = Array.isArray(base.learningGameRefs) ? [] : (base.learnedGames || []);
      await archiveConfirmedLearningGames(params.runOwnerId, [...legacyGames, ...params.analyzedGames], params.ChessCtor, params.isCurrentOwner);
      if (!params.isCurrentOwner()) return ' · עדכון הלמידה הופסק לאחר החלפת חשבון.';
      const ingestion = ingestDnaScanIntoEvolutionState(base, params.runOwnerId, {
        scanId: params.reportId, scanTimestampMs: Math.max(scanTimestampMs, base.lastScanTimestampMs || 0),
        source: params.report?.source, analyzedGames: params.analyzedGames, dnaReport: params.report,
        extraMistakes: params.scanMistakes, deferBotUpdate: true,
      }, params.ChessCtor);
      const proposed = { ...ingestion.state, revision: remote.revision + 1,
        learningGameRefs: ingestion.state.learnedGames.map(stableGameFingerprint) };
      if (!params.isCurrentOwner()) return ' · עדכון הלמידה הופסק לאחר החלפת חשבון.';
      const reply = await fetch('/api/evolution-state', {
        method: 'POST', credentials: 'same-origin', cache: 'no-store',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'save-mine', state: encodeEvolutionStateForSave(proposed), revision: proposed.revision, expectedRevision: remote.revision }),
      });
      if (reply.status === 409) continue;
      const ack = await reply.json().catch(() => null);
      if (!reply.ok || ack?.ok !== true || ack.revision !== proposed.revision) {
        status('bot_failed');
        return ' · דוח ה-DNA נשמר, אך שמירת הלמידה לא אושרה בשרת. הבוט הקודם נשאר פעיל.';
      }
      if (!params.isCurrentOwner()) return ' · מצב הלמידה נשמר, אך החשבון הפעיל השתנה.';
      params.onStateUpdated(proposed);
      status(ingestion.status === 'insufficient_games' ? 'needs_more_games'
        : ingestion.status === 'blocked_by_gate' || !proposed.personalBot.active ? 'bot_failed' : 'bot_ready');
      let note = ' · ' + ingestion.messageHe;
      if (remote.isOwner && params.isOwnerAccount && ingestion.shouldPublishPublicOren && proposed.personalBot.active && ingestion.gate?.approved) {
        const pub = await publishPublicOrenBotToServer(proposed.personalBot.active, proposed.personalBot.past, ingestion.gate);
        if (pub.ok && params.isCurrentOwner()) {
          params.onPublicOrenUpdated({ activeSnapshot: proposed.personalBot.active, pastSnapshot: proposed.personalBot.past, updatedAt: new Date().toISOString() });
          note += ' · בוט אורן הציבורי עודכן.';
        } else {
          note += ' · פרסום הבוט הציבורי לא אושר בשרת.';
        }
      }
      return note;
    }
    status('bot_failed');
    return ' · דוח ה-DNA נשמר, אך התנגשות עדכונים מנעה אישור שמירת הלמידה. לא הוחלפה גרסת הבוט.';
  } catch {
    status('bot_failed');
    return ' · עדכון הבוט האישי נכשל (הגרסה הקודמת נשמרה זמינה).';
  }
}
