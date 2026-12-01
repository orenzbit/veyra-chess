import type { PersonalPgnGame } from './past-you-bot.js';
import { PROTECTED_COURSE_GAME_ROWS } from './protected-course-game-ids.js';

function providerId(value: string): string {
  const chess = value.match(/^(?:id:)?chesscom:(\d+)$/i) || value.match(/chess\.com\/(?:game\/(?:live|daily)|live\/game)\/(\d+)/i);
  if (chess) return 'chesscom:' + chess[1];
  const lichess = value.match(/(?:lichess\.org\/(?:game\/)?|^lichess:)([A-Za-z0-9]{8})(?:\b|$)/);
  return lichess ? 'lichess:' + lichess[1] : '';
}

function hash(text: string): number {
  let value = 2166136261;
  for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return value >>> 0;
}

function movesOnly(pgn: string): string {
  return pgn.replace(/^\[[^\n]+\]\s*/gm, ' ').replace(/\{[^}]*\}|\([^)]*\)|\[%clk[^\]]*\]/gi, ' ').replace(/\s+/g, ' ').trim();
}

export function stableCourseGameId(game: PersonalPgnGame): string {
  const pgn = String(game.pgn || '');
  for (const value of [game.id, pgn.match(/^\[Link\s+"([^"]+)"/mi)?.[1], pgn.match(/^\[Site\s+"([^"]+)"/mi)?.[1]]) {
    const id = providerId(String(value || ''));
    if (id) return id;
  }
  const players = ['White','Black','UTCDate','UTCTime','Date','FEN'].map(tag => pgn.match(new RegExp('^\\[' + tag + '\\s+"([^"]+)"', 'mi'))?.[1]?.toLowerCase() || '');
  if (!players.some(Boolean)) return game.id ? 'id:' + game.id : game.fingerprint || 'moves:' + hash(movesOnly(pgn));
  return 'moves:' + hash(players.join('|') + '|' + movesOnly(pgn));
}

const protectedKeys = new Set<string>(PROTECTED_COURSE_GAME_ROWS.flatMap(([id, fingerprint, full, moves]) => [providerId(id), fingerprint, full, moves]));
export function isProtectedCourseGame(game: PersonalPgnGame | null | undefined): boolean {
  if (!game) return false;
  const id = String(game.id || '').replace(/^id:/,'');
  if (protectedKeys.has(id) || protectedKeys.has(game.fingerprint) || protectedKeys.has(stableCourseGameId(game))) return true;
  // Semantic fallback is only needed when a re-export has lost its provider identifier.
  const identified = providerId(id) || providerId(game.pgn?.match(/^\[Link\s+"([^"]+)"/mi)?.[1] || '');
  return !identified && !!game.pgn && protectedKeys.has('sem:' + hash(movesOnly(game.pgn)).toString(16));
}

export type CourseGameSpeed = 'bullet' | 'blitz' | 'rapid' | 'classical';
export type CourseGameSplit = 'train' | 'validation' | 'final';
export function courseGameSplit(game: PersonalPgnGame): CourseGameSplit {
  if (isProtectedCourseGame(game)) return 'final';
  return hash('veyra-course-split-v1:' + stableCourseGameId(game)) % 100 < 15 ? 'validation' : 'train';
}
export function normalizeCourseGameSpeed(value: unknown): CourseGameSpeed | null {
  const speed = String(value || '').trim().toLowerCase();
  return speed === 'bullet' || speed === 'blitz' || speed === 'rapid' || speed === 'classical' ? speed : null;
}
export function courseGamePlayedAt(game: PersonalPgnGame): string | null {
  const raw = String(game.playedAt || game.date || '').replace(/^(\d{4})\.(\d{2})\.(\d{2})$/, '$1-$2-$3');
  const date = new Date(raw);
  if (!Number.isFinite(date.getTime()) || !/^\d{4}-\d\d-\d\d/.test(raw)) return null;
  if (raw.length === 10 && date.toISOString().slice(0,10) !== raw) return null;
  return date.toISOString();
}
