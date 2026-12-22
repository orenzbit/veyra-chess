// Objective ranking of every legal move at one common completed depth, then a tactical gate.
// Keeps game history (repetition, 50 moves). An interrupted depth is never used as proof.
import { uciOf } from './core.mjs';

export const QUALITY_MARGIN_CP = 60; // fixed before the experiment
const MATE = 100000;
const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
const ABORT = Symbol('abort');

const material = (c) => {
  let score = 0;
  for (const row of c.board()) for (const p of row) if (p) score += (p.color === c.turn() ? 1 : -1) * VALUE[p.type];
  return score;
};
const order = (moves) => moves.sort((a, b) => (VALUE[b.captured] || 0) + (b.promotion ? 800 : 0) - (VALUE[a.captured] || 0) - (a.promotion ? 800 : 0));
const play = (c, m) => c.move({ from: m.from, to: m.to, promotion: m.promotion });

// Negamax; scores are from the side to move.
function negamax(c, depth, alpha, beta, ply, ctx) {
  if (++ctx.nodes > ctx.maxNodes || ((ctx.nodes & 31) === 0 && ctx.now() > ctx.deadline)) throw ABORT;
  if (c.isCheckmate()) return -(MATE - ply);
  if (c.isDraw()) return 0;
  const inCheck = c.isCheck();
  let best = -Infinity;
  let moves = c.moves({ verbose: true });
  if (depth <= 0 && !(inCheck && ply < ctx.depth + 2)) { // one bounded check extension
    best = material(c);
    if (best >= beta || ply >= ctx.depth + 3) return best; // capture tail bounded to 3 plies
    alpha = Math.max(alpha, best);
    moves = moves.filter((m) => m.captured || m.promotion);
  }
  for (const m of order(moves)) {
    play(c, m);
    let score;
    try { score = -negamax(c, depth - 1, -beta, -alpha, ply + 1, ctx); } finally { c.undo(); }
    best = Math.max(best, score);
    alpha = Math.max(alpha, score);
    if (alpha >= beta) break;
  }
  return best;
}

export const mateIn = (score) => (Math.abs(score) > MATE - 1000 ? Math.sign(score) * (MATE - Math.abs(score)) : null); // plies, signed

// True when the opponent has an immediate mate after `move`.
export function allowsMateInOne(c, move) {
  play(c, move);
  try { return c.moves({ verbose: true }).some((reply) => reply.next.checkMate); } finally { c.undo(); }
}

export function rankMoves(c, { depth = 2, maxNodes = 200000, deadline = Infinity, now = Date.now } = {}) {
  const legal = c.moves({ verbose: true });
  if (!legal.length || c.isDraw()) return { complete: true, depth: 0, terminal: true, moves: [] };
  const ctx = { nodes: 0, maxNodes, deadline, now, depth: 1 };
  let done = null;
  for (let d = 1; d <= depth; d++) {
    ctx.depth = d;
    const scored = [];
    try {
      for (const m of legal) {
        play(c, m);
        try { scored.push({ move: m, uci: uciOf(m), score: -negamax(c, d - 1, -Infinity, Infinity, 1, ctx) || 0 }); } finally { c.undo(); }
      }
    } catch (error) {
      if (error !== ABORT) throw error;
      break;
    }
    done = { depth: d, moves: scored.sort((a, b) => b.score - a.score) };
  }
  return { complete: done?.depth === depth, depth: done?.depth ?? 0, terminal: false, nodes: ctx.nodes, moves: done?.moves ?? [] };
}

// Survivors of the gate. Style may only reorder these.
export function gate(c, ranked, margin = QUALITY_MARGIN_CP) {
  if (!ranked.moves.length) return [];
  const best = ranked.moves[0].score;
  if (mateIn(best) > 0) return ranked.moves.filter((m) => m.score === best); // never give up a proven (shortest) mate
  const lost = (m) => mateIn(m.score) < 0 || allowsMateInOne(c, m.move);
  const safe = ranked.moves.filter((m) => !lost(m));
  if (!safe.length) return ranked.moves.filter((m) => m.score === best); // every move is mated: longest defence
  return safe.filter((m) => m.score >= safe[0].score - margin);
}
