// Independent checks on the delivered files (schema fields, legality, provenance, references, leakage).
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { Chess, apply } from './lib/engine.mjs';
import { DETECT, context } from './lib/detect.mjs';
const OUT = new URL('../', import.meta.url).pathname, V1 = OUT + '../legend-style-v1/';
const j = (f) => JSON.parse(readFileSync(OUT + f, 'utf8'));
const results = []; const check = (name, checked, failures) => results.push({ name, checked, failed: failures.length, examples: failures.slice(0, 5) });
const walk = (d) => readdirSync(OUT + d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (['work'].includes(e.name) ? [] : walk(d + e.name + '/')) : [d + e.name]));
const jsons = walk('').filter((f) => f.endsWith('.json'));
check('json_parses', jsons.length, jsons.filter((f) => { try { j(f); return false; } catch { return true; } }));
const P = j('players/tal/positions.json'), schema = j('schemas/position.schema.json');
check('position_required_fields', P.length, P.filter((p) => schema.required.some((k) => p[k] === undefined)).map((p) => p.position_id));
const games = new Map(JSON.parse(readFileSync(OUT + 'work/cc0-games.json', 'utf8')).map((g) => [g.game_id, g]));
const bad = [];
for (const p of P) {
  const g = games.get(p.game_id); let f = g?.start_fen;
  if (!g || g.dataset_split !== 'train' || p.source_license !== 'CC0-1.0') { bad.push(p.position_id + ':source'); continue; }
  for (const u of g.uci.slice(0, p.ply - 1)) f = apply(f, u).fen();
  const m = new Chess(p.fen).move({ from: p.played_move_uci.slice(0, 2), to: p.played_move_uci.slice(2, 4), promotion: p.played_move_uci[4] });
  if (f !== p.fen || g.uci[p.ply - 1] !== p.played_move_uci || !m || m.san !== p.played_move_san) bad.push(p.position_id);
  for (const x of [...p.candidate_moves, ...p.verified_solutions]) { try { apply(p.fen, x.uci); } catch { bad.push(p.position_id + ':' + x.uci); } }
  for (const l of p.alternative_lines) { const c = apply(p.fen, p.played_move_uci); for (const s of l.line_san) if (!c.move(s)) { bad.push(p.position_id + ':line'); break; } }
}
check('position_replay_from_source_game', P.length, bad);
const key = (f) => f.split(' ').slice(0, 4).join(' ');
const dup = (l) => l.filter((x, i) => l.indexOf(x) !== i);
check('unique_position_ids', P.length, dup(P.map((p) => p.position_id)));
check('unique_fens', P.length, dup(P.map((p) => key(p.fen))));
// Leakage: no position may equal one in a v1 held-out Tal game or in the v1 blind-review set.
const v1 = JSON.parse(readFileSync(V1 + 'work/tal.parsed.json', 'utf8'));
const hold = new Set(readFileSync(V1 + 'game-ledger.csv', 'utf8').split('\n').filter((l) => l.startsWith('tal,Tal.pgn,') && l.includes(',holdout,')).map((l) => Number(l.split(',')[2])));
const held = new Set();
for (const i of hold) { const r = v1[i]; if (!r?.ok) continue; const c = new Chess(r.startFen); for (const [n, u] of r.uci.entries()) { if (n >= 11) held.add(key(c.fen())); c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); } }
for (const l of readFileSync(V1 + 'blind-review/positions.jsonl', 'utf8').split('\n').filter(Boolean)) { const p = JSON.parse(l); if (p.player === 'tal') held.add(key(p.fen)); }
check('no_holdout_or_blind_positions', P.length, P.filter((p) => held.has(key(p.fen))).map((p) => p.position_id));
const ids = new Set(P.map((p) => p.position_id)), ex = j('players/tal/exercises.json'), exams = j('players/tal/exams.json');
const refs = [...ex.exercises, ...ex.guess_the_move].map((x) => x.position_id), examIds = [...exams.interim, ...exams.final];
check('references_resolve', refs.length + examIds.length, [...refs, ...examIds].filter((i) => !ids.has(i)));
check('exam_isolated_from_practice', examIds.length, examIds.filter((i) => refs.includes(i)));
const lessons = j('players/tal/lessons.json').lessons; const lbad = [];
for (const l of lessons) for (const e of l.exercises) for (const m of [e.game_move, ...e.alternatives]) { try { apply(e.fen, m.uci); } catch { lbad.push(e.exercise_id); } }
check('lesson_moves_legal', lessons.length, lbad);
check('no_empty_files', walk('').length, walk('').filter((f) => statSync(OUT + f).size < 40));
const AR = j('learning/adaptive-rules.json').rules, diag = j('learning/assessment-rules.json').diagnostic.position_ids;
check('rules_have_positions', AR.length, AR.filter((r) => r.recommended_positions.available === 0).map((r) => r.rule_id));
check('diagnostic_resolves_and_no_exam_items', diag.length, diag.filter((i) => !ids.has(i) || examIds.includes(i)));
// Concept map checks.
const C = ['tactical', 'positional', 'strategic', 'endgames', 'calculation'].flatMap((f) => j('concepts/' + f + '.json').concepts);
const cids = new Set(C.map((c) => c.concept_id)), csch = j('schemas/concept.schema.json');
check('concepts_at_least_120', C.length, C.length >= 120 ? [] : [String(C.length)]);
check('concept_required_fields', C.length, C.filter((c) => csch.required.some((k) => c[k] === undefined || c[k] === '')).map((c) => c.concept_id));
for (const k of ['concept_id', 'name_he', 'name_en']) check('unique_' + k, C.length, dup(C.map((c) => c[k])));
check('concept_dependencies_exist', C.length, C.flatMap((c) => c.dependencies.filter((d) => !cids.has(d)).map((d) => c.concept_id + '>' + d)));
const byId = new Map(C.map((c) => [c.concept_id, c])), state = new Map(), cycles = [];
const visit = (id) => { if (state.get(id) === 2) return; if (state.get(id) === 1) { cycles.push(id); return; } state.set(id, 1); for (const d of byId.get(id)?.dependencies ?? []) visit(d); state.set(id, 2); };
C.forEach((c) => visit(c.concept_id));
check('concept_graph_acyclic', C.length, cycles);
const examples = C.flatMap((c) => [c.examples.correct, c.examples.misleading].filter(Boolean).map((e) => ({ c, e }))), xbad = [], xdet = [], xleak = [];
const examKeys = new Set(P.filter((p) => p.dataset_split === 'exam_reserve').map((p) => key(p.fen)));
for (const { c, e } of examples) {
  const g = games.get(e.game_id); let f = g?.start_fen, prev = null;
  if (!g || g.dataset_split !== 'train') { xbad.push(c.concept_id + ':source'); continue; }
  for (const u of g.uci.slice(0, e.ply - 1)) { const x = context(f, u, prev); prev = { cap: !!x.m.cap, to: x.m.to }; f = apply(f, u).fen(); }
  if (f !== e.fen || g.uci[e.ply - 1] !== e.move_uci) { xbad.push(c.concept_id); continue; }
  if (!DETECT[c.board_features.detector](context(e.fen, e.move_uci, prev))) xdet.push(c.concept_id);
  if (held.has(key(e.fen)) || examKeys.has(key(e.fen))) xleak.push(c.concept_id);
}
check('concept_example_replay_from_source_game', examples.length, xbad);
check('concept_example_matches_detector', examples.length, xdet);
check('concept_example_no_holdout_blind_or_exam', examples.length, xleak);
const exr = C.flatMap((c) => c.exercises);
check('concept_exercises_resolve_and_no_exam_items', exr.length, exr.filter((i) => !ids.has(i) || examIds.includes(i)));
writeFileSync(OUT + 'validation/validation-results.json', JSON.stringify(results, null, 1));
writeFileSync(OUT + 'validation/duplicate-report.json', JSON.stringify(results.filter((r) => r.name.startsWith('unique')), null, 1));
writeFileSync(OUT + 'validation/evidence-report.json', JSON.stringify({ verified_traits: 0, partially_supported: 1, stress_4M: (({ rows, ...x }) => x)(j('validation/stress-4M.json')), targets: j('validation/targets.json') }, null, 1));
for (const r of results) console.log(r.failed ? 'FAIL' : 'PASS', r.name, r.checked, r.failed, r.examples.join(' '));
