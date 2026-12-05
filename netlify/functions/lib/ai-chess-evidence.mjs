import { Chess, validateFen } from '../../../rules-src/chess-compat.mjs';
import { loadEngine } from './engine-node.mjs';

export const AI_CHESS_ENGINE_VERSION = 'veyra-wasm-v1';
export const DEFAULT_CHESS_SEARCH_BUDGET = Object.freeze({ maxDepth: 8, nodeLimit: 50_000 });
export const MAX_CHESS_SEARCH_BUDGET = Object.freeze({ maxDepth: 12, nodeLimit: 250_000 });
const MAX_CACHE_ENTRIES = 128;
const evidenceCache = new Map();

function fail(code) {
  throw new Error(code);
}

function normalizeBudget(budget = {}) {
  if (!budget || typeof budget !== 'object' || Array.isArray(budget)) fail('AI_CHESS_BUDGET_INVALID');
  const maxDepth = budget.maxDepth ?? DEFAULT_CHESS_SEARCH_BUDGET.maxDepth;
  const nodeLimit = budget.nodeLimit ?? DEFAULT_CHESS_SEARCH_BUDGET.nodeLimit;
  if (!Number.isInteger(maxDepth) || maxDepth < 2 || maxDepth > MAX_CHESS_SEARCH_BUDGET.maxDepth) {
    fail('AI_CHESS_DEPTH_LIMIT_INVALID');
  }
  if (!Number.isInteger(nodeLimit) || nodeLimit < 1_000 || nodeLimit > MAX_CHESS_SEARCH_BUDGET.nodeLimit) {
    fail('AI_CHESS_NODE_LIMIT_INVALID');
  }
  return { maxDepth, nodeLimit };
}

function legalMovesForFen(fen) {
  try {
    const game = new Chess(fen);
    return game.moves({ verbose: true }).map((move) => move.lan);
  } catch {
    fail('AI_CHESS_FEN_INVALID');
  }
}

function remember(key, value) {
  evidenceCache.delete(key);
  evidenceCache.set(key, value);
  while (evidenceCache.size > MAX_CACHE_ENTRIES) evidenceCache.delete(evidenceCache.keys().next().value);
}

export function clearChessEvidenceCacheForTests() {
  evidenceCache.clear();
}

/**
 * Deterministic, bounded chess evidence for the AI.
 * This calls Veyra's existing WASM engine, not an external AI provider.
 * Scores remain in centipawns from White's point of view.
 */
export async function analyzePositionForCoach({ fen, budget, engine, engineVersion = AI_CHESS_ENGINE_VERSION } = {}) {
  if (typeof fen !== 'string' || fen.length > 128 || !validateFen(fen).ok) fail('AI_CHESS_FEN_INVALID');
  if (typeof engineVersion !== 'string' || !engineVersion || engineVersion.length > 80) fail('AI_CHESS_ENGINE_VERSION_INVALID');
  const limits = normalizeBudget(budget);
  const cacheKey = JSON.stringify([engineVersion, fen.trim(), limits.maxDepth, limits.nodeLimit]);
  if (evidenceCache.has(cacheKey)) {
    const cached = evidenceCache.get(cacheKey);
    evidenceCache.delete(cacheKey);
    evidenceCache.set(cacheKey, cached);
    return { ...cached, cacheHit: true };
  }

  const activeEngine = engine || await loadEngine();
  if (!activeEngine || typeof activeEngine.search !== 'function') fail('AI_CHESS_ENGINE_UNAVAILABLE');

  let result;
  try {
    result = activeEngine.search(fen.trim(), limits);
  } catch {
    fail('AI_CHESS_ENGINE_FAILED');
  }
  if (!result || typeof result !== 'object') fail('AI_CHESS_ENGINE_INVALID_RESULT');

  const legalMoves = legalMovesForFen(fen.trim());
  const bestMoveUci = typeof result.uci === 'string' ? result.uci.toLowerCase() : null;
  if (bestMoveUci && !legalMoves.includes(bestMoveUci)) fail('AI_CHESS_ENGINE_ILLEGAL_MOVE');
  if (!bestMoveUci && legalMoves.length > 0) fail('AI_CHESS_ENGINE_MOVE_MISSING');

  const evidence = Object.freeze({
    fen: fen.trim(),
    bestMoveUci,
    evaluationCp: Number.isFinite(result.score) ? Math.max(-100_000, Math.min(100_000, Math.trunc(result.score))) : null,
    evaluationPerspective: 'white',
    depth: Number.isInteger(result.depth) ? result.depth : null,
    // The existing WASM wrapper exposes the real node count under raw.nodes.
    nodes: Number.isSafeInteger(result.nodes) ? result.nodes : Number.isSafeInteger(result.raw?.nodes) ? result.raw.nodes : null,
    legalMoveCount: legalMoves.length,
    isGameOver: legalMoves.length === 0,
    engineVersion,
    searchBudget: Object.freeze({ ...limits }),
    source: 'veyra-chess-engine',
    cacheHit: false,
  });
  remember(cacheKey, evidence);
  return { ...evidence };
}

/**
 * Checks legality and reports agreement with the engine's top choice.
 * A legal move that is not the top engine move is NOT automatically labelled bad.
 */
export function verifySuggestedMove({ fen, suggestedMoveUci, engineBestMoveUci } = {}) {
  if (typeof fen !== 'string' || fen.length > 128 || !validateFen(fen).ok) fail('AI_CHESS_FEN_INVALID');
  if (typeof suggestedMoveUci !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(suggestedMoveUci)) {
    return { legal: false, reason: 'invalid_move_format', engineBestMatch: false };
  }
  const candidate = suggestedMoveUci.toLowerCase();
  const legalMoves = legalMovesForFen(fen.trim());
  const legal = legalMoves.includes(candidate);
  if (!legal) return { legal: false, reason: 'illegal_move', engineBestMatch: false };
  const engineBestMatch = typeof engineBestMoveUci === 'string'
    ? candidate === engineBestMoveUci.toLowerCase()
    : null;
  return {
    legal: true,
    reason: engineBestMatch === true ? 'matches_engine_top_choice' : 'legal_move_requires_quality_context',
    engineBestMatch,
  };
}
