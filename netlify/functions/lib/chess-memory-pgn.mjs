import { Chess } from '../../../rules-src/chess-compat.mjs';
import { parseHeaders } from './puzzle-sources.mjs';

function normalizedRaw(pgn) {
  return String(pgn || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
}

function dateOnly(value) {
  const raw = String(value || '');
  const date = raw.replace(/^(\d{4})\.(\d{2})\.(\d{2})$/, '$1-$2-$3');
  return /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date + 'T00:00:00Z')) ? date : null;
}

function signature(pgn) {
  try {
    const headers = parseHeaders(pgn);
    const fen = String(headers.SetUp || '') === '1' ? String(headers.FEN || '') : '';
    const initial = fen ? new Chess(fen) : new Chess();
    const replay = new Chess();
    replay.loadPgn(String(pgn));
    const moves = replay.history({ verbose: true }).map(move => `${move.from}${move.to}${move.promotion || ''}`);
    if (!moves.length) return null;
    return {
      initialFen: initial.fen(), moves,
      white: String(headers.White || '').trim().toLowerCase(),
      black: String(headers.Black || '').trim().toLowerCase(),
      date: dateOnly(headers.UTCDate || headers.Date),
    };
  } catch { return null; }
}

// Legal PGNs compare by initial position, complete UCI sequence and any shared identity headers.
// Malformed records compare only by exact normalized source text, so retries converge without
// treating two different malformed records as the same game.
export function sameRecordedGame(firstPgn, secondPgn) {
  const first = signature(firstPgn), second = signature(secondPgn);
  if (!first || !second) return !first && !second && normalizedRaw(firstPgn) === normalizedRaw(secondPgn);
  if (first.initialFen !== second.initialFen || first.moves.length !== second.moves.length ||
      first.moves.some((move, index) => move !== second.moves[index])) return false;
  for (const key of ['white', 'black', 'date']) if (first[key] && second[key] && first[key] !== second[key]) return false;
  return true;
}
