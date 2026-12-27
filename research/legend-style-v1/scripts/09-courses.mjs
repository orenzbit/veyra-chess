// S06: a course plan per player, built from claims + evidence. Plans only; one full lesson exists (tal).
import { readFileSync, writeFileSync } from 'node:fs';
import { OUT, PLAYERS } from './common.mjs';
const policy = JSON.parse(readFileSync(OUT + 'bot-policy.spec.json'));
const GOAL = {
  capture: 'להשוות בין הכאה מיידית לבין השארת המתח', check: 'לשאול מה השח משיג לפני שנותנים אותו', queen_trade: 'להחליט מתי חילוף מלכות משרת אותך',
  piece_trade: 'לבחור אם לחלף כלי או לשמור עליו', offer: 'לבדוק מה הצעת חומר קונה ומה התשובה של היריב', castle: 'לתזמן הצרחה לפי איומים ולא מהרגל',
  into_half: 'לבדוק אם חדירה לחצי היריב נתמכת', retreat: 'להשוות בין נסיגה לבין שמירה על הפעילות', develop: 'לפתח לפני שפותחים במבצעים',
  king_center: 'להחליט מתי המלך בסיום צריך להתקרב למרכז', rook_open: 'להחליט לאיזה טור הצריח שייך',
};
const courses = {};
for (const p of PLAYERS.map((x) => x.id)) {
  const prof = JSON.parse(readFileSync(`${OUT}profiles/${p}.json`)), prefs = policy.players[p].preferences.filter((r) => r.role !== 'not_implementable');
  const chapters = prefs.map((r, i) => {
    const e = prof.claims.find((c) => c.feature === r.feature).evidence || {};
    const g = (list) => (list || []).slice(0, 2).map((x) => ({ game_id: x.game_id, file: x.file, record_index: x.index, move_number: x.move_number, fen_before: x.fen_before, move: x.move }));
    return { order: i + 1, feature: r.feature, finding: r.label, evidence_level: r.role === 'candidate' ? 'ממצא שעבר את הסף ושרד (לפחות חלקית) ניסיון הפרכה' : 'השערה בלבד', direction: r.direction,
      learning_goal_he: GOAL[r.feature] || r.label, source_positions: g(e.supporting), comparison_positions: g(e.opposing || e.counter || e.counterexamples),
      independent_test: { status: 'NOT_BUILT', rule_he: '8 עמדות ממשחקי אימון שלא מופיעות כאן, חצי שבהן ההעדפה מתאימה וחצי שלא; תשובות בקובץ נפרד, מאומתות בחיפוש או במנוע מאושר' },
      review_he: 'אחרי יום ואחרי שבוע, עמדה אחת מהפרק בלי רמזים' };
  });
  courses[p] = { player: p, coach: 'owl', status: 'PLAN_ONLY', repertoire_first_moves: prof.repertoire,
    note_he: chapters.length ? (prefs.some((r) => r.role === 'candidate') ? 'קורס סגנון עם ממצא אחד לפחות שעומד.' : 'כל הפרקים הם השערות. להציג כ"משחקים לדוגמה", לא כ"ככה חשב השחקן".') : 'נתונים לא מספיקים לסגנון ייחודי. להציע קורס "משחקים לדוגמה" לפי רפרטואר בלבד.', chapters };
}
writeFileSync(OUT + 'lessons/courses.json', JSON.stringify(courses, null, 1));
let md = '# תוכניות קורס (הינשוף הוא המאמן)\n\nתכנון בלבד. שיעור מלא אחד קיים: [tal.md](tal.md). הפרקים נגזרים מהממצאים, ולא מהמוניטין של השחקן.\n';
for (const c of Object.values(courses)) {
  md += `\n## ${c.player}\n${c.note_he}\n\n- **פרק 0, היכרות:** הפתיחות הנפוצות במשחקיו (שכיחות, לא המלצה). לבן: ${c.repertoire_first_moves.white.top.slice(0, 2).map((t) => t.moves).join(' · ')}. שחור: ${c.repertoire_first_moves.black.top.slice(0, 2).map((t) => t.moves).join(' · ')}.\n`;
  for (const h of c.chapters) md += `- **פרק ${h.order}: ${h.learning_goal_he}.** ${h.evidence_level}. ממצא: ${h.finding} (${h.direction === 'prefer' ? 'יותר' : 'פחות'} מהיריבים). משחקי מקור: ${h.source_positions.map((s) => `${s.file} #${s.record_index} מסע ${s.move_number}`).join('; ') || '—'}. השוואה: ${h.comparison_positions.map((s) => `#${s.record_index} מסע ${s.move_number}`).join('; ') || '—'}. מבחן: טרם נבנה.\n`;
}
writeFileSync(OUT + 'lessons/courses.md', md);
console.log(Object.values(courses).map((c) => c.player + ':' + c.chapters.length + ':' + c.chapters.map((h) => h.source_positions.length + '/' + h.comparison_positions.length).join(',')).join(' '));
