// Authored content: Owl response library and the corrected lesson (re-sourced to the CC0 copy of the same game).
import { readFileSync, writeFileSync } from 'node:fs';
import { apply, Chess } from './lib/engine.mjs';
const OUT = new URL('../', import.meta.url).pathname;
const g = JSON.parse(readFileSync(OUT + 'work/cc0-games.json', 'utf8')).find((x) => x.game_id === 'cc0tal-4c11c8b7aaad9d69');
const eng = JSON.parse(readFileSync(OUT + 'validation/engine-tal-lesson.json', 'utf8')).points;
const P0 = eng[0].fen; let fen = g.start_fen, start = -1;
for (const [i, u] of g.uci.entries()) { if (fen === P0) { start = i; break; } fen = apply(fen, u).fen(); }
if (start < 0) throw new Error('lesson position not found in the CC0 game');
const line = g.uci.slice(start, start + 9);
const san = (f, u) => new Chess(f).move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san;
const evalOf = (id) => { const r = eng.find((p) => p.id === id).runs.at(-1); return { best: r.best, scores_white_cp: Object.fromEntries(Object.entries(r.moves).map(([u, m]) => [u, m.score_white_cp])), node_limit: r.node_limit }; };
const ex = (id, offset, q_he, q_en, verdict, fb_he, fb_en, alts) => { const f = eng.find((p) => p.id === id).fen, u = g.uci[start + offset];
  return { exercise_id: 'les-tal-01-' + id, fen: f, side_to_move: f.split(' ')[1] === 'w' ? 'white' : 'black', question_he: q_he, question_en: q_en, game_move: { uci: u, san: san(f, u) }, verdict, feedback_he: fb_he, feedback_en: fb_en,
    alternatives: alts.map((a) => ({ uci: a, san: san(f, a) })), engine: evalOf(id) }; };
const lesson = { lesson_id: 'les-tal-01', version: '2.0', player_id: 'tal', unit: 'Piece Sacrifices', title_he: 'לפתוח קו: בוטביניק – טל, 1960, משחק 6', title_en: 'Opening a line: Botvinnik – Tal, 1960, game 6',
  source: { game_id: g.game_id, source: 'brianerdelyi/ChessPGN@d5931a52', source_license: 'CC0-1.0', start_ply: start + 1, game_line_uci: line },
  goal_he: 'לפני הצעת חומר: לומר מה היא פותחת, מה היא תוקפת, ומה התשובה הטובה ביותר של היריב.', goal_en: 'Before offering material, say what it opens, what it attacks and what the best reply is.',
  measurable_goal: 'בשתי עמדות העברה: לבחור מסע ולנקוב בתשובה הטובה של היריב, בלי רמזים.', prerequisites: ['מזלג', 'אלכסון פתוח', 'ערך הכלים'],
  core_idea_he: 'הקרבה מעשית יכולה להיות שווה פחות מהמסע השקט לפי המנוע, ועדיין להציב ליריב בעיות קשות.', core_idea_en: 'A practical sacrifice can score below a quiet move by the engine and still set hard problems.',
  explanation_short_he: 'טל נתן פרש כדי לפתוח את האלכסון של הרץ ב־g7. לפי Chessy זה לא היה המסע הטוב ביותר. בהמשך בוטביניק טעה.',
  explanation_short_en: 'Tal gave a knight to open the g7 bishop. Chessy says it was not the best move. Botvinnik later erred.',
  explanation_deep_he: 'במסע 21 Chessy מעדיף 21...Nf6. אחרי 21...Nf4 22.gxf4 exf4 יש ללבן 23.a3, ששומר יתרון ברור יותר מ־23.Bd2 שבמשחק. אחרי 23.Bd2 Qxb2 24.Rab1 f3, התשובה 25.Rxb2 שבמשחק נותנת לשחור יתרון, ואילו 25.Bxf3 הייתה משאירה ללבן יתרון קל.',
  explanation_deep_en: 'At move 21 Chessy prefers 21...Nf6. After 21...Nf4 22.gxf4 exf4, 23.a3 keeps more for White than the game move 23.Bd2. After 23.Bd2 Qxb2 24.Rab1 f3, the game move 25.Rxb2 favours Black, while 25.Bxf3 would have left White slightly better.',
  demo_position: P0,
  exercises: [
    ex('d1', 0, 'איך פותחים את האלכסון, ובאיזה מחיר?', 'How can the diagonal be opened, and at what price?', 'ENGINE_DISPUTES',
      'המסע של המשחק. הוא מציב בעיות, אבל המנוע מעדיף Nf6 השקט. שתי התשובות מתקבלות.', 'The game move. It sets problems, but the engine prefers the quiet Nf6. Both answers are accepted.', ['h5f6']),
    ex('d2', 4, 'על מה לוחצים עכשיו?', 'What do you pressure now?', 'ENGINE_AGREES', 'נכון. המלכה מחזירה רגלי ונכנסת לעומק.', 'Correct. The queen wins back a pawn and gets in deep.', ['g7e5']),
    ex('d3', 6, 'המלכה מותקפת. חייבים להזיז אותה?', 'Your queen is attacked. Must it move?', 'ENGINE_UNCLEAR',
      'f3 מאיים על שני כלים. גם Bxb1 טוב, ולפי המנוע לפחות באותה מידה.', 'f3 threatens two pieces. Bxb1 is also good, at least as good by the engine.', ['f5b1']),
  ],
  typical_mistakes_he: ['להקריב בלי לבדוק את התשובה החזקה ביותר', 'להניח שמה שעבד במשחק היה נכון', 'להזיז כלי מותקף בלי לחפש איום נגדי'],
  owl_he: ['מה זה פותח?', 'מה התשובה הכי חזקה שלו?', 'גם מהלך שניצח יכול להיות טעות.'], owl_en: ['What does it open?', 'What is the strongest reply?', 'A winning game can still contain a bad move.'],
  independent_practice: { fen: eng[2].fen, side: 'white', instruction_he: 'שחק את לבן במסע 23 נגד הבוט. מצא דרך לשמור את החומר.', instruction_en: 'Play White at move 23 against the bot and find a way to keep the material.' },
  mastery_test: { items: 'exams.json interim', pass_criteria_he: 'לפחות 80% בלי רמזים' }, related: ['positions.json: categories sacrifice_engine_ok, apparent_offer_tactically_covered'],
  review_after_days: [1, 7, 21], status: 'DRAFT: engine-checked (shallow engine), not tested on learners', supersedes: 'research/legend-style-v1/lessons/tal.json (its note on 25.Rxb2 was misleading; its source file licence was unverified)' };
writeFileSync(OUT + 'players/tal/lessons.json', JSON.stringify({ lessons: [lesson] }, null, 1));
const M = (id, he1, he2, en1, en2) => ({ id, he: { short: he1, medium: he2 }, en: { short: en1, medium: en2 }, deep: 'from the position record: explanation_he/en and alternative_lines' });
writeFileSync(OUT + 'players/tal/owl-messages.json', JSON.stringify({ speaker: 'owl', note: 'טקסט מקורי של הינשוף. אין בו ציטוטים של שחקנים.', messages: [
  M('correct', 'זה המסע.', 'זה המסע. אמור עכשיו במשפט מה הוא מאיים.', 'That is the move.', 'That is the move. Now say in one sentence what it threatens.'),
  M('almost_correct', 'קרוב מאוד.', 'הרעיון נכון. בדוק את סדר המסעים ואת התשובה החזקה ביותר.', 'Very close.', 'The idea is right. Check the move order and the strongest reply.'),
  M('tactical_error', 'יש לו תשובה.', 'לפני המסע הזה בדוק את כל השחים וההכאות שלו. אחד מהם משנה הכול.', 'There is a reply.', 'Before this move, check all his checks and captures. One of them changes everything.'),
  M('strategic_error', 'איזה כלי השתפר?', 'המסע לא מפסיד מיד, אבל לא משפר כלי ולא עוצר תוכנית שלו.', 'Which piece improved?', 'This does not lose at once, but it improves no piece and stops no plan.'),
  M('missed_chance', 'היה כאן יותר.', 'הייתה כאן הזדמנות. חזור לעמדה וחפש קודם מסעים כופים.', 'There was more.', 'There was a chance here. Go back and look for forcing moves first.'),
  M('good_sacrifice', 'הקרבה שמחזיקה.', 'נתת חומר, והמנוע לא מוצא בזה ירידה. זכור מה קיבלת בתמורה.', 'The sacrifice holds.', 'You gave material and the engine finds no loss in it. Remember what you got for it.'),
  M('bad_sacrifice', 'מה קיבלת בתמורה?', 'נתת חומר ויש לו הגנה. לפני הקרבה מצא את התשובה הטובה ביותר שלו.', 'What did you get for it?', 'You gave material and there is a defence. Find his best reply before sacrificing.'),
  M('apparent_offer', 'זה נראה תלוי. זה לא.', 'אם הוא יכה, תקבל את החומר בחזרה. כדאי לדעת לחשב את זה עד הסוף.', 'It looks loose. It is not.', 'If he takes, you get the material back. Calculate it to the end.'),
  M('defensive_move', 'הגנה טובה.', 'עצרת את האיום לפני שהמשכת בתוכנית שלך.', 'Good defence.', 'You stopped the threat before going on with your plan.'),
  M('quiet_move', 'שקט וחזק.', 'לא כל מסע טוב הוא שח או הכאה. המסע הזה משפר ומכין.', 'Quiet and strong.', 'Not every good move is a check or a capture. This one improves and prepares.'),
  M('personal_improvement', 'קודם זה לא הלך לך.', 'בעמדות מהסוג הזה טעית בעבר, והפעם מצאת. נחזור לזה בעוד כמה ימים.', 'This used to beat you.', 'You missed this kind before and found it now. We will come back to it in a few days.'),
  M('repeated_mistake', 'אותו דפוס שוב.', 'זו הפעם החוזרת של אותה טעות. נתרגל עכשיו שלוש עמדות קצרות עליה.', 'Same pattern again.', 'This mistake has come back. Let us drill three short positions on it.'),
  M('too_fast', 'עצור לשנייה.', 'ענית מהר. ספור שחים, הכאות ואיומים ואז בחר.', 'Pause a second.', 'That was quick. Count checks, captures and threats, then choose.'),
  M('too_slow', 'בחר שני מועמדים.', 'אל תחשב הכול. בחר שני מסעים, בדוק כל אחד עד הסוף, והחלט.', 'Pick two candidates.', 'Do not calculate everything. Pick two moves, finish each one, decide.'),
  M('hint_used', 'עם רמז זה נחשב חלקית.', 'העמדה תחזור בלי רמז. שם נדע אם זה יושב.', 'A hint counts as partial.', 'This position will return without a hint. That will show if it stuck.'),
  M('test_pass', 'עברת.', 'עברת את המבחן. נשמור את הנושא בחזרה מרווחת.', 'Passed.', 'You passed. The topic goes into spaced review.'),
  M('test_fail', 'עוד לא.', 'עוד לא עברת. נחזור לשתי העמדות שהיו קשות וננסה שוב.', 'Not yet.', 'Not passed yet. We will redo the two hardest positions and try again.'),
] }, null, 1));
console.log('lesson start ply', start + 1, line.join(' '));
