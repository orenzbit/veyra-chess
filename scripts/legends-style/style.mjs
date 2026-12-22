// Explainable style model: conditional logit over the gated candidates of one position.
import { uciOf } from './core.mjs';
import { rankMoves, gate } from './search.mjs';

export const FEATURES = ['capture', 'check', 'pawnMove', 'castle', 'centre', 'advance', 'kingPressure', 'mobility', 'queenTrade', 'retreat'];
const file = (s) => s.charCodeAt(0) - 97;
const rank = (s) => Number(s[1]) - 1;

export function features(c, m) {
  const us = c.turn();
  const forward = (rank(m.to) - rank(m.from)) * (us === 'w' ? 1 : -1);
  const enemy = c.board().flat().find((p) => p && p.type === 'k' && p.color !== us).square;
  const dist = (s) => Math.max(Math.abs(file(s) - file(enemy)), Math.abs(rank(s) - rank(enemy)));
  const before = c.moves().length;
  c.move({ from: m.from, to: m.to, promotion: m.promotion });
  const check = c.isCheck() ? 1 : 0;
  // Own mobility after the move, counted by handing the turn back. Skipped (neutral) when in check.
  let mobility = 0;
  if (!check) {
    const f = c.fen().split(' ');
    f[1] = us; f[3] = '-';
    mobility = (new c.constructor(f.join(' ')).moves().length - before) / 10;
  }
  c.undo();
  return [
    m.captured ? 1 : 0, check, m.piece === 'p' ? 1 : 0, /[kq]/.test(m.flags) ? 1 : 0,
    ['d4', 'e4', 'd5', 'e5'].includes(m.to) ? 1 : 0, Math.max(0, forward) / 4,
    (dist(m.from) - dist(m.to)) / 4, mobility, m.piece === 'q' && m.captured === 'q' ? 1 : 0, forward < 0 ? 1 : 0,
  ];
}

export const phaseOf = (ply, fen) => (ply < 20 ? 'opening' : (fen.split(' ')[0].match(/[qrbn]/gi) || []).length <= 6 ? 'end' : 'middle');

// One evaluation example. The chosen move is recorded next to the candidates and never used to build them.
export function example(c, chosenUci, meta, searchOptions) {
  const ranked = rankMoves(c, searchOptions);
  const kept = ranked.complete ? gate(c, ranked) : [];
  return { ...meta, legal: c.moves().length, chosen: chosenUci, complete: ranked.complete,
    candidates: kept.map((k) => ({ uci: uciOf(k.move), score: k.score, x: features(c, k.move) })) };
}

const dot = (w, x) => x.reduce((sum, v, i) => sum + v * w[i], 0);
export function probabilities(weights, candidates) {
  const z = candidates.map((c) => (weights ? dot(weights, c.x) : 0));
  const top = Math.max(...z);
  const e = z.map((v) => Math.exp(v - top));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}

// Gradient ascent on the log-likelihood with an L2 pull toward `prior` (hierarchical shrinkage:
// with few examples the player weights stay near the population weights).
export function train(examples, { prior = null, lambda = 5, steps = 150, rate = 0.5 } = {}) {
  const base = prior || FEATURES.map(() => 0);
  const w = [...base];
  const usable = examples.filter((e) => e.candidates.length > 1 && e.candidates.some((c) => c.uci === e.chosen));
  if (!usable.length) return w;
  for (let s = 0; s < steps; s++) {
    const g = w.map((v, i) => -lambda * (v - base[i]));
    for (const e of usable) {
      const p = probabilities(w, e.candidates);
      e.candidates.forEach((c, j) => {
        const delta = (c.uci === e.chosen ? 1 : 0) - p[j];
        for (let i = 0; i < g.length; i++) g[i] += delta * c.x[i];
      });
    }
    for (let i = 0; i < w.length; i++) w[i] += (rate * g[i]) / usable.length;
  }
  return w;
}

export function validProfile(profile) {
  return Array.isArray(profile) && profile.length === FEATURES.length && profile.every(Number.isFinite);
}

// Picks a move: objective ranking, gate, then style among survivors only.
// An incomplete search or a broken profile turns style off.
export function chooseStyledMove(c, profile, options = {}) {
  const ranked = rankMoves(c, options);
  if (ranked.terminal) return { uci: null, style: false, reason: 'terminal' };
  if (!ranked.complete) return { uci: ranked.moves[0]?.uci ?? null, style: false, reason: 'incomplete-search' };
  const kept = gate(c, ranked);
  if (!validProfile(profile)) return { uci: kept[0].uci, style: false, reason: 'no-profile' };
  const p = probabilities(profile, kept.map((k) => ({ x: features(c, k.move) })));
  return { uci: kept[p.indexOf(Math.max(...p))].uci, style: true, reason: 'styled', candidates: kept.length };
}
