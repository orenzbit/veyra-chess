import { Chess } from '../../../rules-src/chess-compat.mjs';
import { parseHeaders } from './puzzle-sources.mjs';

const RESULT_TOKENS = new Set(['1-0', '0-1', '1/2-1/2', '*']);
const MAX_MEMORY_PLIES = 10000;

export function normalizedRaw(pgn) {
  return String(pgn || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
}

export function memoryDate(value) {
  const raw = String(value || '');
  const date = raw.replace(/^(\d{4})\.(\d{2})\.(\d{2})$/, '$1-$2-$3');
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) return null;
  const instant = Date.parse(date + 'T00:00:00Z');
  return Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === date ? date : null;
}

function boardPieceAt(fen, square) {
  const [placement] = String(fen || '').split(/\s+/);
  const [file, rank] = String(square || '');
  const row = placement?.split('/')[8 - Number(rank)];
  if (!row || !/[a-h]/.test(file)) return null;
  let fileIndex = 0;
  for (const token of row) {
    if (/^[1-8]$/.test(token)) fileIndex += Number(token);
    else {
      if (fileIndex === file.charCodeAt(0) - 97) return token;
      fileIndex++;
    }
  }
  return null;
}

function validEnPassantFen(fen) {
  const fields = String(fen || '').trim().split(/\s+/);
  if (fields.length !== 6 || fields[3] === '-') return fields.length === 6;
  if (fields[4] !== '0') return false;
  const [targetFile, targetRank] = fields[3];
  const whiteToMove = fields[1] === 'w';
  const expectedTargetRank = whiteToMove ? '6' : '3';
  const capturedRank = whiteToMove ? '5' : '4';
  const vacatedRank = whiteToMove ? '7' : '2';
  const capturedPawn = whiteToMove ? 'p' : 'P';
  return targetRank === expectedTargetRank &&
    boardPieceAt(fen, fields[3]) === null &&
    boardPieceAt(fen, `${targetFile}${capturedRank}`) === capturedPawn &&
    boardPieceAt(fen, `${targetFile}${vacatedRank}`) === null;
}

function validCastlingFen(fen) {
  const fields = String(fen || '').trim().split(/\s+/);
  if (fields.length !== 6 || fields[2] === '-') return fields.length === 6;
  const required = { K: [['e1', 'K'], ['h1', 'R']], Q: [['e1', 'K'], ['a1', 'R']],
    k: [['e8', 'k'], ['h8', 'r']], q: [['e8', 'k'], ['a8', 'r']] };
  return [...fields[2]].every(right => required[right]?.every(([square, piece]) => boardPieceAt(fen, square) === piece));
}

function splitHeaderAndBody(source) {
  const lines = source.split('\n');
  let index = 0;
  const headerLines = [];
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index++; continue; }
    if (!/^\s*\[[A-Za-z0-9_]+\s+"(?:[^"\\]|\\.)*"\]\s*$/.test(line)) break;
    headerLines.push(line.trim());
    index++;
  }
  return { headerLines, body: lines.slice(index).join('\n') };
}

// A clock belongs to the preceding mainline ply. Do not zip a flat list of
// annotations with moves: a missing clock would shift every subsequent label.
function mainlineTokens(body) {
  const tokens = [], clockSecondsAfter = [];
  let terminalResult = null, variationDepth = 0, start = 0;
  let clockIndex = -1, seenClock = false;
  function addMoves(text) {
    for (let token of text.replace(/\$\d+/g, ' ').split(/\s+/)) {
      if (!token) continue;
      if (/^\d+\.|^\.+$/.test(token)) clockIndex = -1;
      token = token.replace(/^\d+\.{1,3}/, '');
      if (!token || /^\.+$/.test(token)) continue;
      if (terminalResult !== null) return false;
      if (RESULT_TOKENS.has(token)) {
        terminalResult = token;
        clockIndex = -1;
        continue;
      }
      tokens.push(token);
      if (token === 'ep' || token === 'e.p.') continue;
      if (clockSecondsAfter.length >= MAX_MEMORY_PLIES) return false;
      clockIndex = clockSecondsAfter.length;
      seenClock = false;
      clockSecondsAfter.push(null);
    }
    return true;
  }
  function addClock(comment) {
    if (clockIndex < 0 || !/\[%clk\b/i.test(comment)) return;
    const match = /\[%clk\s+(\d{1,5}):([0-5]\d):([0-5]\d(?:\.\d+)?)\s*\]/i.exec(comment);
    const ambiguous = seenClock || (comment.match(/\[%clk\b/gi) || []).length !== 1;
    clockSecondsAfter[clockIndex] = !ambiguous && match
      ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]) : null;
    seenClock = true;
  }
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (!'{}();'.includes(c)) continue;
    if (!variationDepth && !addMoves(body.slice(start, i))) return null;
    if (c === '{' || c === ';') {
      let end = body.indexOf(c === '{' ? '}' : '\n', i + 1);
      if (end === -1 && c === '{') return null;
      if (end === -1) end = body.length;
      const comment = body.slice(i + 1, end);
      if (c === '{' && comment.includes('{')) return null;
      if (!variationDepth) addClock(comment);
      i = end;
    } else if (c === '(') variationDepth++;
    else if (c === ')' && variationDepth) variationDepth--;
    else return null;
    start = i + 1;
  }
  if (variationDepth || !addMoves(body.slice(start))) return null;
  return { tokens, terminalResult, clockSecondsAfter };
}

/** Strict mainline replay for Chess Memory. The caller retains the original PGN bytes. */
export function validateMemoryPgn(pgn, { replay: shouldReplay = true } = {}) {
  if (typeof pgn !== 'string' || !pgn.trim()) return { legal: false, structuralValid: false, reason: 'empty_pgn' };
  try {
    // Normalize only the parser input. The raw source PGN is never rewritten in storage.
    const source = pgn.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trim();
    const { headerLines, body } = splitHeaderAndBody(source);
    const headers = parseHeaders(headerLines.join('\n'));
    if (Object.keys(headers).length !== headerLines.length) {
      return { legal: false, structuralValid: false, reason: 'duplicate_or_invalid_header', headers };
    }
    const setup = String(headers.SetUp || '');
    const fen = String(headers.FEN || '').trim();
    if (setup && setup !== '0' && setup !== '1') return { legal: false, structuralValid: false, reason: 'invalid_setup_header', headers };
    if (setup === '1' && !fen || fen && setup !== '1') return { legal: false, structuralValid: false, reason: 'invalid_setup_fen_pair', headers };
    if (headers.Result && !RESULT_TOKENS.has(String(headers.Result))) return { legal: false, structuralValid: false, reason: 'invalid_result_header', headers };

    const initialFen = setup === '1' ? fen : undefined;
    const replay = new Chess(initialFen);
    // The rules layer normalizes away an unavailable en-passant square.
    // Validate the supplied FEN before relying on its normalized form.
    if (initialFen && !validCastlingFen(initialFen)) return { legal: false, structuralValid: false, reason: 'invalid_castling_fen', headers };
    if (initialFen && !validEnPassantFen(initialFen)) return { legal: false, structuralValid: false, reason: 'invalid_en_passant_fen', headers };
    const parsed = mainlineTokens(body);
    if (!parsed || !parsed.tokens.length) return { legal: false, structuralValid: false, reason: 'invalid_or_empty_movetext', headers };
    if (parsed.terminalResult && headers.Result && parsed.terminalResult !== headers.Result) {
      return { legal: false, structuralValid: false, reason: 'result_mismatch', headers };
    }
    if (!shouldReplay) {
      if (parsed.tokens.some((token, index) => (token === 'e.p.' || token === 'ep') &&
          (index === 0 || parsed.tokens[index - 1] === 'e.p.' || parsed.tokens[index - 1] === 'ep'))) {
        return { legal: false, structuralValid: false, reason: 'orphan_en_passant_marker', headers };
      }
      return { legal: null, structuralValid: true, headers, initialFen: replay.fen(), moveCount: parsed.clockSecondsAfter.length, clockSecondsAfter: parsed.clockSecondsAfter };
    }
    let moveCount = 0;
    let lastMoveWasEnPassant = false;
    for (const token of parsed.tokens) {
      if (token === 'e.p.' || token === 'ep') {
        if (!lastMoveWasEnPassant) return { legal: false, structuralValid: false, reason: 'orphan_en_passant_marker', headers };
        lastMoveWasEnPassant = false;
        continue;
      }
      const move = replay.move(token);
      if (!move) return { legal: false, structuralValid: false, reason: 'illegal_movetext', headers };
      lastMoveWasEnPassant = move.isEnPassant();
      const before = move.before;
      if (!validCastlingFen(before)) return { legal: false, structuralValid: false, reason: 'invalid_castling_fen', headers };
      if (!validEnPassantFen(before)) return { legal: false, structuralValid: false, reason: 'invalid_en_passant_fen', headers };
      if (move.isEnPassant()) {
        const fields = before.split(/\s+/);
        const expectedFromRank = fields[1] === 'w' ? '5' : '4';
        if (move.piece !== 'p' || move.color !== fields[1] || move.from[1] !== expectedFromRank ||
            fields[3] !== move.to || !validEnPassantFen(before)) {
          return { legal: false, structuralValid: false, reason: 'illegal_en_passant', headers };
        }
      }
      if (++moveCount > MAX_MEMORY_PLIES) return { legal: false, structuralValid: false, reason: 'too_many_plies', headers };
    }
    const moves = replay.history({ verbose: true });
    const terminalResult = parsed.terminalResult || null;
    return { legal: true, structuralValid: true, headers, initialFen: new Chess(initialFen).fen(), moves, terminalResult, clockSecondsAfter: parsed.clockSecondsAfter };
  } catch {
    return { legal: false, structuralValid: false, reason: 'invalid_pgn' };
  }
}

// Legacy rows were already marked legal only after the old strict SAN replay.
// Recheck the PGN structure cheaply on reads; full replay occurs at import/backfill.
export function inspectMemoryPgnForRead(gameJson) {
  if (gameJson?.legalPgn !== true) return { legal: false, standard: false };
  const pgn = typeof gameJson.pgn === 'string' ? gameJson.pgn : '';
  const structure = validateMemoryPgn(pgn, { replay: false });
  const variant = String(gameJson.variant || structure.headers?.Variant || 'standard').trim().toLowerCase();
  const legal = Boolean(structure.structuralValid);
  const date = memoryDate(structure.headers?.UTCDate || structure.headers?.Date);
  return { legal, date, clockSecondsAfter: structure.clockSecondsAfter, standard: legal && variant === 'standard' && String(structure.headers?.Variant || 'standard').trim().toLowerCase() === 'standard' };
}

export function isMemoryPgnTrainingValid(gameJson) {
  return gameJson?.legalPgn === true && Number.isInteger(gameJson?.plyCount) && gameJson.plyCount > 0 &&
    inspectMemoryPgnForRead(gameJson).standard;
}

function signature(pgn) {
  const validated = validateMemoryPgn(pgn);
  if (!validated.legal) return null;
  return {
    initialFen: validated.initialFen,
    moves: validated.moves.map(move => `${move.from}${move.to}${move.promotion || ''}`),
    white: String(validated.headers.White || '').trim().toLowerCase(),
    black: String(validated.headers.Black || '').trim().toLowerCase(),
    date: memoryDate(validated.headers.UTCDate || validated.headers.Date),
  };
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
