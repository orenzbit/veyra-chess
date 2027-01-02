// Builds players/tal/{positions,exercises,exams,model-games}.json from engine evidence. Text states only measured facts.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { Chess, apply } from './lib/engine.mjs';
import { fromFen, attackers, VAL } from './lib/board.mjs';
import { mateMoves } from './lib/tactics.mjs';
import { held } from './lib/held.mjs';
const OUT = new URL('../', import.meta.url).pathname;
const jl = (f) => readFileSync(OUT + f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const games = new Map(JSON.parse(readFileSync(OUT + 'work/cc0-games.json', 'utf8')).map((g) => [g.game_id, g]));
const rows = [0, 1].flatMap((i) => jl(`work/confirm-${i}.jsonl`)).sort((a, b) => (a.game_id + String(a.ply).padStart(3, '0')).localeCompare(b.game_id + String(b.ply).padStart(3, '0')));
const uniq = new Map([0, 1].flatMap((i) => jl(`work/unique-${i}.jsonl`)).map((u) => [u.key, u]));
const material = JSON.parse(readFileSync(OUT + 'work/material.json', 'utf8'));
// 4M-node recheck (12-recheck.mjs) of every dispute and every solution; run build -> recheck -> build.
const recheck = new Map([0, 1].flatMap((i) => (existsSync(`${OUT}work/recheck-${i}.jsonl`) ? jl(`work/recheck-${i}.jsonl`) : [])).map((r) => [r.position_id.replace('tal--', 'tal-'), r]));
const PIECE = { p: ['רגלי', 'pawn'], n: ['פרש', 'knight'], b: ['רץ', 'bishop'], r: ['צריח', 'rook'], q: ['מלכה', 'queen'], k: ['מלך', 'king'] };
const idx = (s) => (s.charCodeAt(0) - 97) + 8 * (s[1] - 1), nm = (i) => 'abcdefgh'[i & 7] + ((i >> 3) + 1);
const san = (fen, line) => { const out = []; let f = fen; for (const u of line) { const c = new Chess(f); const m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); if (!m) break; out.push(m.san); f = c.fen(); } return out; };
const cp = (x) => (x >= 1500 ? 'יתרון מכריע' : x <= -1500 ? 'חיסרון מכריע' : (x >= 0 ? '+' : '−') + (Math.abs(x) / 100).toFixed(1));
const cpEn = (x) => (x >= 1500 ? 'decisive advantage' : x <= -1500 ? 'decisive disadvantage' : (x >= 0 ? '+' : '−') + (Math.abs(x) / 100).toFixed(1));
function doubleAttack(fenAfter, to) {
  const s = fromFen(fenAfter), me = s.b[idx(to)], targets = [];
  for (let i = 0; i < 64; i++) { const p = s.b[i]; if (!p || p.c === me.c || !attackers(s.b, i, me.c).includes(idx(to))) continue;
    if (p.t === 'k' || VAL[p.t] > VAL[me.t] || (VAL[p.t] >= 3 && !attackers(s.b, i, p.c).length)) targets.push(nm(i)); }
  return targets.length >= 2 ? targets : null;
}
const positions = [], dropped = [], leaked = [];
const seenFen = new Set();
for (const r of rows) {
  const g = games.get(r.game_id), key = r.game_id + ':' + r.ply, d = r.deep;
  const d1 = r.e_best - r.e_played, d2 = d.e_best - d.e_played;
  const re = recheck.get(`tal-${r.game_id.slice(7, 14)}-${String(r.ply).padStart(3, '0')}`);
  const agree = d1 <= 60 && d2 <= 60, dispute = d1 >= 150 && d2 >= 150 && (!re || re.drop >= 150);
  const verdict = agree ? 'ENGINE_AGREES' : dispute ? 'ENGINE_DISPUTES' : 'ENGINE_UNCLEAR';
  const quiet = !r.capture && !r.check && !r.in_check && r.offer_net <= 0;
  const cats = [];
  // Material the opponent can really keep after 4 plies of best material defence (tactics.mjs); SEE alone over-reports.
  const mt = material[key], deficit = mt ? mt.before - mt.forced : 0;
  if (deficit >= 2) cats.push(agree ? 'sacrifice_engine_ok' : dispute ? 'sacrifice_engine_disputed' : 'sacrifice_engine_unclear');
  else if (deficit === 1 && !r.capture && agree) cats.push('pawn_or_small_investment');
  else if (r.offer_net >= 2 && !r.in_check && deficit <= 0 && agree) cats.push('apparent_offer_tactically_covered');
  if (dispute) cats.push('mistake');
  if (agree) {
    if (quiet && d.best === r.played && r.npm > 26) cats.push('quiet_decision');
    if (d.e_best <= -80 && d.e_best > -1500) cats.push('defence');
    if (r.npm <= 26) cats.push('endgame');
    if (d.best === r.played && (r.check || r.capture) && d.e_best >= 150) cats.push('tactic');
  }
  const lost = g.result === (g.tal_color === 'w' ? '0-1' : '1-0');
  if (lost) cats.push('from_tal_loss');
  if (!cats.filter((c) => c !== 'from_tal_loss').length) { dropped.push(key); continue; }
  const fen4 = r.fen.split(' ').slice(0, 4).join(' ');
  if (held.has(fen4)) { leaked.push(key); continue; }
  if (seenFen.has(fen4)) { dropped.push(key); continue; }
  seenFen.add(fen4);
  const m = new Chess(r.fen).move({ from: r.played.slice(0, 2), to: r.played.slice(2, 4), promotion: r.played[4] });
  const u = uniq.get(key);
  const margin = u && u.ranked[0].uci === r.played && u.ranked[1] ? u.ranked[0].score - u.ranked[1].score : null;
  const after = apply(r.fen, r.played).fen();
  const mates = d.e_played >= 1500 ? mateMoves(fromFen(r.fen), 2) : [];
  const fork = doubleAttack(after, r.played.slice(2, 4));
  const motifs = [r.capture && 'capture', r.check && 'check', deficit >= 2 && 'material_sacrifice', r.offer_net >= 2 && !r.in_check && deficit <= 0 && 'apparent_offer', fork && 'double_attack', mates.includes(r.played) && 'mate_in_2'].filter(Boolean);
  const bestSan = san(r.fen, [d.best])[0], line = san(after, d.pv_after_played);
  const solutions = mates.length ? mates.map((x) => ({ uci: x, san: san(r.fen, [x])[0], method: 'exhaustive mate search (proof)' }))
    : margin >= 100 && (!re || re.best === r.played) ? [{ uci: r.played, san: m.san, method: 'Chessy: every legal move ranked, top four at 1M nodes', margin_cp: margin }] : [];
  const side = r.fen.split(' ')[1] === 'w' ? 'white' : 'black';
  const [he, en] = PIECE[m.piece];
  const isSac = cats.some((c) => c.startsWith('sacrifice')) || cats.includes('pawn_or_small_investment');
  const q = dispute ? ['טל טעה או לקח כאן סיכון. מה היית משחק במקומו, ולמה?', 'Tal erred or took a risk here. What would you play instead, and why?']
    : isSac ? ['אפשר להציע כאן חומר. מה תשחק, ומה היריב יכול לענות?', 'Material can be offered here. What do you play, and what can the opponent answer?']
      : cats.includes('defence') ? ['אתה בלחץ. איזה מסע מחזיק את העמדה?', 'You are under pressure. Which move holds the position?']
        : ['מה המסע שלך? בדוק קודם שח, הכאה ואיום.', 'What is your move? Check checks, captures and threats first.'];
  const expHe = `טל שיחק ${m.san}.${deficit >= 2 ? ` טל נשאר בגירעון חומר של ${deficit} נקודות בבדיקת 4 חצאי־מסעים.` : r.offer_net >= 2 && !r.in_check && deficit <= 0 ? ` נראה שאפשר לזכות בחומר על ${r.offer_square}, אבל בבדיקת 4 חצאי־מסעים טל לא מפסיד חומר.` : ''}${fork ? ` הכלי שזז תוקף בו־זמנית את ${fork.join(' ו־')}.` : ''} הערכת Chessy לאחר המסע, מצד טל: ${cp(d.e_played)}.${d.best !== r.played ? ` המנוע מעדיף ${bestSan} (${cp(d.e_best)}).` : ''}${line.length ? ` המשך מנוע (לא הוכחה): ${line.join(' ')}.` : ''}`;
  const expEn = `Tal played ${m.san}.${deficit >= 2 ? ` Tal stays ${deficit} points down in a 4-ply material check.` : r.offer_net >= 2 && !r.in_check && deficit <= 0 ? ` ${r.offer_square} looks takeable, but a 4-ply material check shows Tal loses nothing.` : ''}${fork ? ` The moved piece attacks ${fork.join(' and ')} at once.` : ''} Chessy after the move, from Tal's side: ${cpEn(d.e_played)}.${d.best !== r.played ? ` The engine prefers ${bestSan} (${cpEn(d.e_best)}).` : ''}${line.length ? ` Engine continuation (not a proof): ${line.join(' ')}.` : ''}`;
  positions.push({ position_id: `tal-${r.game_id.slice(7, 14)}-${String(r.ply).padStart(3, '0')}`, player_id: 'tal', game_id: r.game_id, source: 'brianerdelyi/ChessPGN@d5931a52', source_license: 'CC0-1.0',
    event: g.event, year: Number(g.date.slice(0, 4)) || null, white: g.white, black: g.black, result: g.result, ply: r.ply, fen: r.fen, side_to_move: side,
    played_move_san: m.san, played_move_uci: r.played, engine_best_san: bestSan, engine_best_uci: d.best,
    pedagogical_move_uci: solutions[0]?.uci || (agree ? r.played : null),
    candidate_moves: (u ? u.ranked : [{ uci: r.played, score: d.e_played }, ...(d.best !== r.played ? [{ uci: d.best, score: d.e_best }] : [])]).map((x) => ({ uci: x.uci, san: san(r.fen, [x.uci])[0], score_tal_cp: x.score })),
    verified_solutions: solutions, alternative_lines: line.length ? [{ after: m.san, line_san: line, kind: 'engine continuation, 250k nodes per ply' }] : [],
    categories: cats, motifs, strategic_themes: [cats.includes('endgame') && 'endgame', cats.includes('defence') && 'defence', isSac && 'material_for_activity_to_be_authored'].filter(Boolean),
    teaching_objective: dispute ? 'להשוות בין מסע המשחק לבדיקה' : isSac ? 'לבדוק הצעת חומר לפני ביצוע' : cats.includes('defence') ? 'למצוא משאב הגנה' : cats.includes('endgame') ? 'טכניקת סיום' : cats.includes('quiet_decision') ? 'לשקול מסע שקט' : 'חישוב טקטי',
    difficulty: { level: Math.min(5, 1 + (r.best !== r.played) + quiet + isSac + (solutions.length && !mates.length ? 1 : 0)), method: 'heuristic, not validated on learners' },
    prerequisites: ['legal moves', 'material values'], common_mistakes: [],
    question_he: q[0], question_en: q[1], hint_he: `המסע במשחק היה של ${he}.`, hint_en: `The game move was made by a ${en}.`,
    explanation_he: expHe, explanation_en: expEn,
    owl_short_he: dispute ? 'גם טל טעה. בדוק את התשובה של היריב.' : isSac ? 'לפני הקרבה: מה היא פותחת, ומה התשובה?' : 'שח, הכאה, איום. ואז להחליט.',
    owl_short_en: dispute ? 'Even Tal erred. Check the reply.' : isSac ? 'Before a sacrifice: what does it open, and what is the reply?' : 'Checks, captures, threats. Then decide.',
    text_status: 'AUTO_TEMPLATE_FROM_ENGINE_FACTS (needs human teaching review)',
    historical_context: `${g.white} – ${g.black}, ${g.event || g.site}, ${g.date.slice(0, 4)}, ${g.result}.`,
    validation_status: verdict, engine_validation: { recheck_4M: re ? { best: re.best, drop_cp: re.drop } : null, engine: 'Chessy (MIT)', shallow_nodes: 150000, deep_nodes: 1000000, deep_depth: d.depth, shallow: { e_played: r.e_played, e_best: r.e_best }, deep: { e_played: d.e_played, e_best: d.e_best, best: d.best } },
    confidence: mates.length ? 'high' : verdict === 'ENGINE_UNCLEAR' ? 'low' : solutions.length ? 'medium' : 'medium-low', dataset_split: 'train' });
}
const has = (p, c) => p.categories.includes(c);
// Exercises need one clear answer that equals the game move. Every 5th is reserved for exams and used nowhere else.
const solved = positions.filter((p) => p.validation_status === 'ENGINE_AGREES' && p.verified_solutions.some((s) => s.uci === p.played_move_uci));
const examPool = solved.filter((_, i) => i % 5 === 4), exam = new Set(examPool.map((p) => p.position_id));
const exercises = solved.filter((p) => !exam.has(p.position_id));
const gtmAll = positions.filter((p) => p.validation_status === 'ENGINE_AGREES' && !exam.has(p.position_id));
const gtm = Array.from({ length: Math.min(100, gtmAll.length) }, (_, i) => gtmAll[Math.floor((i * gtmAll.length) / Math.min(100, gtmAll.length))]);
for (const p of positions) p.dataset_split = exam.has(p.position_id) ? 'exam_reserve' : 'train';
const w = (n, d) => writeFileSync(OUT + 'players/tal/' + n, JSON.stringify(d, null, 1));
w('positions.json', positions);
w('exercises.json', { exercises: exercises.map((p) => ({ exercise_id: 'ex-' + p.position_id, position_id: p.position_id, level: p.difficulty.level, prompt_he: p.question_he, answer_uci: p.verified_solutions.map((s) => s.uci) })),
  guess_the_move: gtm.map((p) => ({ item_id: 'gtm-' + p.position_id, position_id: p.position_id, full_credit: [p.played_move_uci], also_accept: p.engine_best_uci !== p.played_move_uci ? [p.engine_best_uci] : [] })) });
const take = (n, k) => examPool.filter((_, i) => i % k === n).map((p) => p.position_id);
w('exams.json', { status: 'DRAFT', pass_rule_he: 'לפחות 80% נכונות (סף זמני, לא כויל על לומדים)', size_note: 'היעד היה 20 שאלות למבחן; יש פחות עמדות עם פתרון יחיד', interim: take(0, 2), final: take(1, 2) });
const cnt = (c) => positions.filter((p) => has(p, c)).length;
w('model-games.json', { target: 100, note: 'משחקים שנבחרו לספר (הטיה: רוב ניצחונות). 9 משחקים נוספים שמורים למבחן ולא נכללים.', games: [...games.values()].filter((g) => g.dataset_split === 'train').map((g) => ({
  game_id: g.game_id, white: g.white, black: g.black, event: g.event, year: Number(g.date.slice(0, 4)) || null, result: g.result, eco: g.eco, tal_color: g.tal_color, uci: g.uci,
  moments: positions.filter((p) => p.game_id === g.game_id).map((p) => ({ position_id: p.position_id, ply: p.ply, categories: p.categories })), source_license: 'CC0-1.0', annotation_status: 'engine moments only, no authored commentary' })) });
const lossGames = [...games.values()].filter((g) => g.dataset_split === 'train' && g.result === (g.tal_color === 'w' ? '0-1' : '1-0')).length;
const report = [
  ['model games', 100, [...games.values()].filter((g) => g.dataset_split === 'train').length], ['unique learning positions', 500, positions.length], ['guess the move', 100, gtm.length],
  ['sacrifice examples (engine ok)', 50, cnt('sacrifice_engine_ok')], ['quiet decisions', 50, cnt('quiet_decision')], ['mistakes (engine disputes both budgets)', 30, cnt('mistake')], ['defence', 30, cnt('defence')], ['endgames', 30, cnt('endgame')],
  ['Tal loss games', 20, lossGames], ['unjustified sacrifices (engine disputes)', 20, cnt('sacrifice_engine_disputed')]].map(([name, target, got]) => ({ name, target, got, shortfall: Math.max(0, target - got) }));
const extra = { unclear_sacrifices: cnt('sacrifice_engine_unclear'), pawn_or_small_investments: cnt('pawn_or_small_investment'), apparent_offers: cnt('apparent_offer_tactically_covered'), offers_checked: Object.keys(material).length, offers_without_real_deficit: Object.values(material).filter((x) => x.forced >= x.before).length, exercises: exercises.length, exam_reserve: examPool.length, mate_in_2: positions.filter((p) => p.motifs.includes('mate_in_2')).length, dropped_unconfirmed: dropped.length, excluded_holdout_overlap: leaked.length };
writeFileSync(OUT + 'validation/targets.json', JSON.stringify({ targets: report, extra }, null, 1));
console.table(report); console.log(extra);
