// Builds concepts/*.json. Examples come ONLY from CC0 train games, found by a detector and checked at 1M nodes; otherwise left empty.
import { readFileSync, writeFileSync, appendFileSync, existsSync } from 'node:fs';
import { DETECT, context } from './lib/detect.mjs';
import { held, key } from './lib/held.mjs';
import { apply, search, child, clamp, Chess } from './lib/engine.mjs';
const OUT = new URL('../', import.meta.url).pathname;
const games = JSON.parse(readFileSync(OUT + 'work/cc0-games.json', 'utf8')).filter((g) => g.dataset_split === 'train');
const P = JSON.parse(readFileSync(OUT + 'players/tal/positions.json', 'utf8'));
const examFen = new Set(P.filter((p) => p.dataset_split === 'exam_reserve').map((p) => key(p.fen)));
const talRows = new Map(readFileSync(OUT + 'work/mine.jsonl', 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((r) => [r.game_id + ':' + r.ply, r]));
// Every move of every train game, with board context.
const moves = [];
for (const g of games) { let fen = g.start_fen, prev = null;
  for (let i = 0; i < g.uci.length; i++) { const u = g.uci[i], x = context(fen, u, prev); if (!x) break;
    if (!held.has(key(fen)) && !examFen.has(key(fen))) moves.push({ game_id: g.game_id, ply: i + 1, fen, uci: u, x, row: talRows.get(g.game_id + ':' + (i + 1)) });
    prev = { cap: !!x.m.cap, to: x.m.to }; fen = apply(fen, u).fen(); } }
const cacheFile = OUT + 'work/concept-cache.jsonl';
const cache = new Map((existsSync(cacheFile) ? readFileSync(cacheFile, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []).map((r) => [r.k, r]));
function deep(m) {
  const k = key(m.fen) + ' ' + m.uci; if (cache.has(k)) return cache.get(k);
  const known = P.find((p) => key(p.fen) === key(m.fen) && p.played_move_uci === m.uci);
  let r;
  if (known) { const d = known.engine_validation.deep; r = { k, drop: d.e_best - d.e_played, eval: d.e_played }; }
  else { const sign = m.fen.split(' ')[1] === 'w' ? 1 : -1, N = 1000000, root = search(m.fen, N), played = child(m.fen, m.uci, N), best = root.uci === m.uci ? played : child(m.fen, root.uci, N);
    r = { k, drop: clamp(sign * best.score) - clamp(sign * played.score), eval: clamp(sign * played.score) }; }
  cache.set(k, r); appendFileSync(cacheFile, JSON.stringify(r) + '\n'); return r;
}
const san = (m) => new Chess(m.fen).move({ from: m.uci.slice(0, 2), to: m.uci.slice(2, 4), promotion: m.uci[4] }).san;
const example = (m, status, d) => ({ game_id: m.game_id, ply: m.ply, fen: m.fen, move_uci: m.uci, move_san: san(m), status, engine: d ? { nodes: 1000000, drop_cp: d.drop, eval_mover_cp: d.eval } : null, source_license: 'CC0-1.0' });
function find(det) {
  const hits = moves.filter((m) => DETECT[det](m.x));
  const known = new Set(P.filter((p) => p.validation_status === 'ENGINE_AGREES').map((p) => key(p.fen) + p.played_move_uci));
  const rank = (m) => (known.has(key(m.fen) + m.uci) ? 0 : m.row && m.row.e_best - m.row.e_played <= 40 ? 1 : 2);
  const sorted = [...hits].sort((a, b) => rank(a) - rank(b) || (b.row?.e_played ?? -9999) - (a.row?.e_played ?? -9999));
  let correct = null, misleading = null, tries = 0;
  for (const m of sorted) { if (rank(m) === 2 || tries++ >= 3) break; const d = deep(m); if (d.drop <= 60) { correct = example(m, 'ENGINE_AGREES', d); break; } }
  tries = 0;
  for (const m of hits.filter((h) => h.row && h.row.e_best - h.row.e_played >= 200).sort((a, b) => (b.row.e_best - b.row.e_played) - (a.row.e_best - a.row.e_played))) { if (tries++ >= 2) break; const d = deep(m); if (d.drop >= 150) { misleading = example(m, 'ENGINE_DISPUTES', d); break; } }
  if (!correct && hits.length) { const m = sorted[0]; correct = example(m, 'BOARD_PATTERN_ONLY', null); }
  return { hits: hits.length, correct, misleading };
}
const FILES = { t: 'tactical', k: 'tactical', a: 'positional', p: 'positional', s: 'positional', r: 'strategic', d: 'strategic', f: 'strategic', o: 'strategic', e: 'endgames', c: 'calculation', v: 'calculation' };
const CAT = { t: 'tactical', k: 'king_safety_and_attack', a: 'piece_activity', p: 'positional', s: 'pawn_structures', r: 'strategic', d: 'decision_making', f: 'defence', o: 'openings', e: 'endgames', c: 'calculation', v: 'visualization' };
const rows = readFileSync(OUT + 'concepts/source.psv', 'utf8').split('\n').filter(Boolean).map((l) => l.split('|'));
const concepts = rows.map(([id, c, he, en, dhe, den, rec, inv, qhe, qen, ohe, oen, deps, diff, det]) => {
  const ex = det ? find(det) : { hits: 0, correct: null, misleading: null };
  const exercises = det ? P.filter((p) => p.validation_status === 'ENGINE_AGREES' && p.dataset_split === 'train' && DETECT[det](context(p.fen, p.played_move_uci))).slice(0, 10).map((p) => p.position_id) : [];
  return { concept_id: id, category: CAT[c], file: FILES[c], name_he: he, name_en: en, definition_he: dhe, definition_en: den, recognition_he: rec, board_features: det ? { detector: det } : { detector: null, described_in: 'recognition_he' },
    dependencies: deps ? deps.split(',') : [], invalid_when_he: inv,
    examples: { correct: ex.correct, misleading: ex.misleading, counter: null, counter_status: 'NOT_AUTHORED', pattern_hits_in_train_games: det ? ex.hits : null },
    algorithmic_detection: det ? { status: 'IMPLEMENTED', function: 'scripts/lib/detect.mjs DETECT.' + det, note: 'narrow approximation of the definition; precision and recall not measured' } : { status: 'NOT_IMPLEMENTED', option: 'needs engine lines or human tagging' },
    questions: { he: qhe, en: qen }, owl: { he: ohe, en: oen }, difficulty: { level: Number(diff), status: 'AUTHOR_ESTIMATE' },
    exercises, mastery: { rule: 'learning/mastery-rules.json#mastered', enough_items: exercises.length >= 10 }, review_status: 'NOT_EXPERT_REVIEWED' };
});
const w = (n, d) => writeFileSync(OUT + 'concepts/' + n + '.json', JSON.stringify(d, null, 1));
for (const f of ['tactical', 'positional', 'strategic', 'endgames', 'calculation']) w(f, { concepts: concepts.filter((c) => c.file === f) });
w('knowledge-graph', { nodes: concepts.map((c) => ({ id: c.concept_id, file: c.file, category: c.category, name_he: c.name_he, name_en: c.name_en })), edges: concepts.flatMap((c) => c.dependencies.map((d) => ({ from: d, to: c.concept_id, type: 'prerequisite' }))) });
writeFileSync(OUT + 'schemas/concept.schema.json', JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', title: 'veyra concept', type: 'object', required: Object.keys(concepts[0]) }, null, 1));
const n = (f) => concepts.filter(f).length;
console.log({ concepts: concepts.length, with_detector: n((c) => c.board_features.detector), correct_engine: n((c) => c.examples.correct?.status === 'ENGINE_AGREES'), pattern_only: n((c) => c.examples.correct?.status === 'BOARD_PATTERN_ONLY'), misleading: n((c) => c.examples.misleading), no_example: n((c) => !c.examples.correct), exercises_any: n((c) => c.exercises.length), exercises_10: n((c) => c.exercises.length >= 10) });
