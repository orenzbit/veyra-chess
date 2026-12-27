// Builds lessons/tal.json + tal.md + separate test answers; refuses to write if any chess claim fails.
import { readFileSync, writeFileSync } from 'node:fs';
import { OUT } from './common.mjs';
import { replay, verifyAll } from './verify-lesson.mjs';
import { toFen, legal, fromFen } from './board.mjs';
import { uci, after } from './tactics.mjs';

const P0 = '2r3k1/pp4bp/3p2p1/3Ppb1n/1qr5/2N1B1PP/PP2QPBK/R1R5 b - - 1 21';
const g = JSON.parse(readFileSync(OUT + 'work/tal.parsed.json'))[362];
const GAME = ['h5f4', 'g3f4', 'e5f4', 'e3d2', 'b4b2', 'a1b1', 'f4f3'];
const at = g.uci.indexOf('h5f4', 40);
if (GAME.some((u, i) => g.uci[at + i] !== u)) throw new Error('pilot line differs from Tal.pgn record 362');
const fenAt = (line, base = P0) => toFen(replay(base, line).s);
const san = (line, base = P0) => replay(base, line).san;
const P1 = P0, P2 = fenAt(GAME.slice(0, 4)), P3 = fenAt(GAME.slice(0, 6));
const COUNTER = '2r2bk1/pp5p/3p2p1/3Ppb1n/1qr5/2N1B1PP/PP3PBK/R1RQ4 b - - 1 21';
const A = (id, type, extra) => ({ id, type, fen: P0, ...extra });
const assertions = [
  // position facts
  A('d1-bishop-blocked', 'not_attacks', { from: 'g7', target: 'c3' }),
  A('d1-c3-two', 'attacks', { from: 'c4', target: 'c3' }),
  A('nf4-queen', 'attacks', { line: ['h5f4'], from: 'f4', target: 'e2' }),
  A('nf4-bishop', 'attacks', { line: ['h5f4'], from: 'f4', target: 'g2' }),
  A('exf4-e3', 'attacks', { line: GAME.slice(0, 3), from: 'f4', target: 'e3' }),
  A('exf4-opens', 'attacks', { line: GAME.slice(0, 3), from: 'g7', target: 'c3' }),
  A('exf4-material', 'material', { line: GAME.slice(0, 3), side: 'b', value: -2 }),
  // opponent replies at move 22 (material from White, 3 further plies)
  A('r22-gxf4', 'search', { line: ['h5f4'], move: 'g3f4', plies: 3, value: 2 }),
  A('r22-qd2', 'search', { line: ['h5f4'], move: 'e2d2', plies: 3, value: 0 }),
  A('r22-bxf4', 'search', { line: ['h5f4'], move: 'e3f4', plies: 3, value: 0 }),
  // move 23: White had replies that keep the extra material
  A('r23-a3', 'search', { line: GAME.slice(0, 3), move: 'a2a3', plies: 5, value: 2 }),
  A('r23-bxa7', 'search', { line: GAME.slice(0, 3), move: 'e3a7', plies: 5, value: 2 }),
  A('r23-bd2', 'search', { line: GAME.slice(0, 3), move: 'e3d2', plies: 5, value: 0 }),
  // decision 1 alternative
  A('alt1-nf6-d5', 'attacks', { line: ['h5f6'], from: 'f6', target: 'd5' }),
  A('alt1-nf6-a7', 'legal', { line: ['h5f6'], move: 'e3a7' }),
  // decision 2
  A('d2-qxb2', 'search', { line: GAME.slice(0, 4), move: 'b4b2', plies: 5, value: 0 }),
  A('d2-f3', 'search', { line: GAME.slice(0, 4), move: 'f4f3', plies: 5, value: -1 }),
  A('d2-be5', 'search', { line: GAME.slice(0, 4), move: 'g7e5', plies: 5, value: 0 }),
  A('d2-be5-discovered', 'in_check', { line: [...GAME.slice(0, 4), 'g7e5', 'a2a3', 'f4f3'] }),
  // decision 3
  A('d3-f3-queen', 'attacks', { line: GAME, from: 'f3', target: 'e2' }),
  A('d3-f3-bishop', 'attacks', { line: GAME, from: 'f3', target: 'g2' }),
  A('d3-f3-search', 'search', { line: GAME.slice(0, 6), move: 'f4f3', plies: 5, value: -1 }),
  A('d3-bxb1-search', 'search', { line: GAME.slice(0, 6), move: 'f5b1', plies: 5, value: 1 }),
  A('r25-rxb2', 'search', { line: GAME, move: 'b1b2', plies: 4, value: 1 }),
  A('r25-bxf3', 'search', { line: GAME, move: 'g2f3', plies: 4, value: 0 }),
  // counter position (constructed: bishop f8 instead of g7, White queen d1 instead of e2)
  { id: 'c-no-diagonal', type: 'not_attacks', fen: COUNTER, line: GAME.slice(0, 3), from: 'f8', target: 'c3' },
  { id: 'c-no-fork', type: 'empty', fen: COUNTER, line: [...GAME.slice(0, 3), 'a2a3', 'f4f3'], target: 'e2' },
  { id: 'c-nf4', type: 'search', fen: COUNTER, move: 'h5f4', plies: 5, value: -2 },
  { id: 'c-nf6', type: 'search', fen: COUNTER, move: 'h5f6', plies: 5, value: 0 },
  A('o-nf4', 'search', { move: 'h5f4', plies: 5, value: -2 }),
  A('o-nf6', 'search', { move: 'h5f6', plies: 5, value: -1 }),
];
const results = verifyAll(assertions);
const bad = results.filter((r) => !r.ok);
if (bad.length) { console.log(bad); process.exit(1); }

// Moves at decision 1 that lose extra material within the horizon get specific feedback.
const s0 = fromFen(P0);
const blunders = legal(s0).map((m) => [uci(m), after(s0, uci(m), 3)]).filter(([u, v]) => v <= -3).map(([u]) => ({ uci: u, san: san([u])[0] }));

const decision = (id, fen, o) => ({ id, fen, side: 'black', ...o });
const lesson = {
  schema: 'veyra-owl-lesson/0.1', id: 'tal-open-line-sacrifice', status: 'DRAFT_FOR_REVIEW', coach: 'owl', opponent: 'tal-bot (practice partner only)',
  title_he: 'להקריב כדי לפתוח קו: בוטביניק – טל, 1960, משחק 6',
  source: { file: 'Tal.pgn', record_index: 362, game_id: '03e10fc508fd0f6f', split: 'train', event: 'World Championship 23th', date: '1960', color: 'black', result: '0-1', start_after: '21.Ra1' },
  link_to_finding: 'טל הציע חומר ב־4.3% מהמסעים החופשיים מול 3.5% אצל יריביו (SUPPORTED; אחרי ניסיון הפרכה בעיקר בשנות ה־50–60). משחק אחד מדגים, לא מוכיח.',
  goal_he: 'לפני הצעת חומר: לומר מה היא פותחת, מה היא תוקפת, ומה התשובה הטובה של היריב.',
  limit_he: 'הבדיקה כאן היא ספירת חומר ומט בלבד, ללא מנוע. לא נטען שאף מסע הוא "הטוב ביותר".',
  observe: { question_he: 'איזה כלי שלך כמעט לא משתתף כרגע, ומה עומד בדרכו?', answer_he: 'הפיל g7: הרגלי e5 שלך חוסם את האלכסון אל c3.', hints_he: ['עבור כלי־כלי ושאל לאן הוא רואה.', 'בדוק את האלכסון הארוך.', 'הרגלי e5 עומד בין g7 ל־c3.'] },
  decisions: [
    decision('d1', P1, { question_he: 'איך אפשר לגרום לאלכסון להיפתח, ובאיזה מחיר?', main: { uci: 'h5f4', san: 'Nf4', played: true },
      hints_he: ['חפש מסע שמכריח את לבן להחליט מיד.', 'אם לבן יכה על משבצת שהרגלי e5 שלך מגן עליה, הרגלי יעזוב את e5.', 'בדוק מסע פרש ל־f4.'],
      why_he: 'הפרש תוקף את המלכה e2 ואת הפיל g2. אם 22.gxf4 exf4, הרגלי תוקף את e3 והפיל g7 רואה את c3. המחיר: פרש תמורת רגלי.',
      opponent_replies: [
        { line: san(['h5f4', 'g3f4']).slice(1), note_he: 'שוחק. לבן מקבל את הפרש; בספירת חומר זו התשובה שמשאירה לו הכי הרבה.' },
        { line: san(['h5f4', 'e2d2']).slice(1), note_he: 'לבן מסרב ומזיז את המלכה; החומר שווה. צריך תכנית חדשה: בדוק מה הפרש f4 עדיין תוקף.' },
        { line: san(['h5f4', 'e3f4']).slice(1), note_he: 'לבן מחליף את הפרש בפיל. החומר שווה, והרגלי שיגיע ל־f4 עדיין פותח את g7.' }],
      good_alternative: { uci: 'h5f6', san: 'Nf6', idea_he: 'לחץ שקט על d5, בלי להקריב.', feedback_he: 'זה רעיון אחר ולגיטימי: מוסיף תוקף על d5. שים לב שהרגלי a7 נשאר פתוח ל־22.Bxa7.' },
      mistake_feedback_he: 'בדוק שני דברים: האם המסע שינה משהו באלכסון g7–c3, והאם לבן יכול להכות משהו בחינם אחריו?',
      material_losing_moves: blunders }),
    decision('d2', P2, { after_he: '22.gxf4 exf4 23.Bd2', question_he: 'הקו פתוח. על איזה כלי או רגלי לבן לוחצים עכשיו?', main: { uci: 'b4b2', san: 'Qxb2', played: true },
      hints_he: ['ספור תוקפים ומגינים בצד המלכה.', 'האלכסון של g7 עובר דרך c3 וממשיך ל־b2.', 'המלכה יכולה להכות ב־b2.'],
      why_he: 'המלכה מחזירה רגלי ותוקפת מתוך עומק המחנה. בספירת חומר ל־5 חצאי־מסעים שחור מחזיר את כל החומר.',
      opponent_replies: [
        { line: ['Rab1'], note_he: 'שוחק: מתקיף את המלכה, ומוביל להחלטה הבאה.' },
        { line: ['23.a3 (במקום 23.Bd2)'], note_he: 'חשוב: במסע 23 היו ללבן a3 או Bxa7 ששומרים יתרון חומר של 2 באופק שנבדק. ההקרבה אינה מוכחת.' }],
      good_alternative: { uci: 'g7e5', san: 'Be5', idea_he: 'להכין ...f3 עם שח מגולה על המלך h2.', feedback_he: 'רעיון טוב אחר: בספירת חומר הוא שקול ל־Qxb2, ומכין שח מגולה.' },
      mistake_feedback_he: 'שאל: איזה איום חדש נוצר, ומה לבן יכול להכות בתשובה?' }),
    decision('d3', P3, { after_he: '23...Qxb2 24.Rab1', question_he: 'המלכה מותקפת. האם חייבים להזיז אותה?', main: { uci: 'f4f3', san: 'f3', played: true },
      hints_he: ['לפני שזזים, חפש איום גדול משל היריב.', 'איזה מסע רגלי תוקף שני כלים?', 'הרגלי f4 יכול להתקדם.'],
      why_he: 'הרגלי ב־f3 תוקף את המלכה e2 ואת הפיל g2. במשחק לבן הכה את המלכה, 25.Rxb2 fxe2.',
      opponent_replies: [
        { line: ['Rxb2', 'fxe2'], note_he: 'שוחק. באופק שנבדק לבן נשאר עם יתרון חומר 1, ורגלי שחור רחוק ב־e2.' },
        { line: ['Bxf3'], note_he: 'תשובה אחרת: באופק שנבדק החומר שווה. כאן צריך מנוע כדי להעריך.' }],
      good_alternative: { uci: 'f5b1', san: 'Bxb1', idea_he: 'להכות את הצריח התוקף.', feedback_he: 'בחירה טובה: בספירת חומר היא משאירה לשחור יותר (+1) מאשר f3 שבמשחק (−1). מה שחסר לך הוא בדיקה אם המזלג של f3 שווה יותר מחומר, וזה לא נבדק.' },
      mistake_feedback_he: 'אם הזזת את המלכה, בדוק מה קורה לחומר ולמלכה הלבנה. לעיתים איום נגדי עדיף על נסיגה.' }),
  ],
  counter_position: { fen: COUNTER, constructed: true, note_he: 'עמדה בנויה, לא ממשחק. שני הבדלים: הפיל השחור ב־f8 (לא g7) והמלכה הלבנה ב־d1 (לא e2).', question_he: 'אותו מסע, 21...Nf4: למה הוא לא מתאים כאן?', answer_he: 'ההקרבה לא קונה כלום: אין אלכסון אל c3, ואין מלכה ב־e2 למזלג. באופק 5 חצאי־מסעים 21...Nf4 מפסיד 2 נקודות, ו־21...Nf6 לא מפסיד כלום.', hints_he: ['השווה את הכלים אחד־אחד.', 'בדוק מה הפיל השחור רואה אחרי exf4.', 'בדוק אם עדיין יש מזלג ...f3.'] },
  practice_game: { start_fen: fenAt(GAME.slice(0, 3)), user_side: 'black', bot_side: 'white', own_moves: 6, success: { material_balance_black_at_least: 0, not_mated: true }, owl_rule_he: 'לפני כל הכאה או הקרבה הינשוף שואל: מה זה פותח, מה זה תוקף, מה התשובה.', note_he: 'עמדת התחלה שבה שחור בחסר 2. ניצחון על הבוט אינו תנאי.' },
  review: { after_days: [1, 7], item_he: 'העמדה של d1 בלי רמזים, ואז עמדת מבחן חדשה.' },
  transfer_test: { file: 'tal.test.json', answers_file: 'tal.answers.json (לא להציג ללומד ולא לטעון לשיעור)' },
  verification: { assertions: results, method: 'board.mjs + חוקי הריפו (chess-compat.js); search = חיפוש חומר/מט ממצה' },
};
writeFileSync(OUT + 'lessons/tal.json', JSON.stringify(lesson, null, 1));

const cand = JSON.parse(readFileSync(OUT + 'work/transfer-candidates.json'));
const items = [cand.find((c) => c.index === 39), cand.find((c) => c.index === 147)];
writeFileSync(OUT + 'lessons/tal.test.json', JSON.stringify({ lesson: lesson.id, rule_he: 'בלי רמזים. לענות: איזה מסע, ואיזה שני דברים הוא משיג.', items: items.map((c, i) => ({ id: 't' + (i + 1), fen: c.fen, side: c.color === 'w' ? 'white' : 'black', source: { file: 'Tal.pgn', record_index: c.index, game_id: c.game_id, split: 'train', event: c.event, date: c.date, white: c.white, black: c.black } })) }, null, 1));
writeFileSync(OUT + 'lessons/tal.answers.json', JSON.stringify({ criteria_he: 'עובר אם המסע נכון וגם ההסבר מזהה את המטרה הכפולה.', items: items.map((c, i) => ({ id: 't' + (i + 1), uci: c.move, san: replay(c.fen, [c.move]).san[0], line: replay(c.fen, c.continuation).san, check: 'המסע היחיד שמרוויח 2+ נקודות חומר באופק 4 חצאי־מסעים (חיפוש ממצה)' })) }, null, 1));

const sec = (d, i) => `### החלטה ${i + 1}${d.after_he ? ' (אחרי ' + d.after_he + ')' : ''}
FEN: \`${d.fen}\`

**שאלה:** ${d.question_he}

**רמזים:** 1) ${d.hints_he[0]} 2) ${d.hints_he[1]} 3) ${d.hints_he[2]}

**במשחק:** ${d.main.san}. ${d.why_he}

**תשובות היריב:**
${d.opponent_replies.map((r) => `- ${r.line.join(' ')} — ${r.note_he}`).join('\n')}

**חלופה טובה: ${d.good_alternative.san}** (${d.good_alternative.idea_he}) ${d.good_alternative.feedback_he}

**משוב על טעות:** ${d.mistake_feedback_he}
`;
writeFileSync(OUT + 'lessons/tal.md', `# שיעור הינשוף — ${lesson.title_he}

**מצב:** טיוטה לבדיקה. **מקור:** Tal.pgn רשומה 362 (אימון), ${lesson.source.event} ${lesson.source.date}, שחור ניצח.

**מה לומדים:** ${lesson.goal_he}

**קשר למחקר:** ${lesson.link_to_finding}

**מגבלה:** ${lesson.limit_he}

## להתבונן (אחרי 21.Ra1)
FEN: \`${P0}\`

**שאלה:** ${lesson.observe.question_he}

**רמזים:** 1) ${lesson.observe.hints_he[0]} 2) ${lesson.observe.hints_he[1]} 3) ${lesson.observe.hints_he[2]}

**תשובה:** ${lesson.observe.answer_he}

## שלוש החלטות מקושרות
${lesson.decisions.map(sec).join('\n')}
## עמדת נגד (בנויה)
FEN: \`${COUNTER}\`

${lesson.counter_position.note_he} **שאלה:** ${lesson.counter_position.question_he}

**רמזים:** 1) ${lesson.counter_position.hints_he[0]} 2) ${lesson.counter_position.hints_he[1]} 3) ${lesson.counter_position.hints_he[2]}

**תשובה:** ${lesson.counter_position.answer_he}

## משחק תרגול
התחלה: \`${lesson.practice_game.start_fen}\` — אתה שחור, הבוט לבן, 6 מסעים. הצלחה: מאזן חומר 0 או יותר ובלי מט. ${lesson.practice_game.owl_rule_he}

## מבחן העברה וחזרה
- עמדות חדשות ב־tal.test.json. התשובות בקובץ נפרד ואינן כאן.
- חזרה אחרי יום ואחרי שבוע.

## בדיקות
${results.length}/${results.length} טענות שחמט אומתו בקוד (tal.json → verification).
`);
console.log('verified', results.length, 'blunders', blunders.map((b) => b.san).join(' '));
