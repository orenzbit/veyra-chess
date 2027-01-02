// S05: bot policy derived mechanically from evidence/claims.json + evidence/falsification.json
import { readFileSync, writeFileSync } from 'node:fs';
import { OUT, PLAYERS } from './common.mjs';
const claims = JSON.parse(readFileSync(OUT + 'evidence/claims.json', 'utf8'));
// Manual reading of evidence/falsification.json (post-hoc cuts, not pre-registered).
const AFTER = {
  'capablanca:retreat': ['נחלש', 'נעלם מול שחקני עילית (16.1% מול 15.9%) ומתהפך בהפסדים.'],
  'morphy:into_half': ['נחלש', 'מתהפך בהפסדים, נעלם בתיקו ומול עילית.'],
  'nakamura:king_center': ['נשרד חלקית', 'מחזיק בתיקו, מול עילית ובחומר שווה; נעלם בהפסדים. מדד סיום בלבד.'],
  'tal:offer': ['נשרד, צומצם', 'מחזיק בתיקו, מול עילית ובחומר שווה; חלש בהפסדים; חזק בעיקר בשנות ה־50–60.'],
  'karpov:offer': ['נשרד', 'אותו כיוון בתיקו, מול עילית, בחומר שווה ובכל העשורים; בהפסדים z=-1.9.'],
  'morphy:develop': ['נחלש', 'נעלם בהפסדים, בתיקו, מול עילית ובשנות ה־60; מרוכז בניצחונות 1840–1850.'],
  'tal:into_half': ['נחלש', 'מתהפך בהפסדים ונעלם בתיקו: כנראה תוצאה של ניצחון.'],
  'carlsen:into_half': ['נחלש', 'מתהפך בהפסדים ונעלם בתיקו: כנראה תוצאה של ניצחון.'],
};
// How each measured feature would be detected at the root, and when the preference must be off.
const DEF = {
  capture: ['מסע הכאה', 'יש הכאה חוקית'], check: ['מסע שנותן שח', 'יש שח חוקי'],
  queen_trade: ['הכאת מלכה במלכה', 'אפשרית'], piece_trade: ['הכאה שווה של קל/צריח', 'אפשרית'],
  offer: ['אחרי המסע SEE של היריב ≥2 נקודות נטו', 'יש מסע כזה בתוך טווח האיכות'],
  sacrifice_kept: ['הצעת חומר שנשאר בה גירעון אחרי 4 חצאי־מסעים', 'דורש חיפוש; לא ניתן לזהות בשורש'],
  pawn_break: ['רגלי שתוקף רגלי', 'יש מסע כזה'], castle: ['הצרחה', 'חוקית'],
  storm: ['קידום רגלי אל מלך שהצריח בצד הנגדי', 'הצרחות נגדיות'], develop: ['יציאת קל משורת הבית', 'עד מסע 15'],
  into_half: ['כלי שאינו רגלי/מלך נכנס לחצי היריב', 'יש מסע כזה'], retreat: ['כלי נסוג לאחור', 'יש מסע כזה'],
  king_center: ['מלך מתקרב למרכז', 'סיום'], rook_open: ['צריח עובר לטור פתוח', 'יש מסע כזה'],
};
const CANCEL = ['יש מט כפוי לבוט (חובה לבחור בו)', 'המסע מאפשר מט כפוי ליריב בטווח החיפוש', 'המסע מחוץ לטווח האיכות (45cp במנוע הנוכחי)', 'בשח: מסעי הגנה בלבד לפי האיכות', 'יש רק מסע חוקי אחד', 'עמדה תיאורטית/ספר (מטופל ברפרטואר)', 'סיום עם תוצאת tablebase ידועה, אם תתווסף'];
const rows = [];
for (const c of claims) {
  if (c.status !== 'SUPPORTED' && c.status !== 'WEAK') continue;
  const key = `${c.player}:${c.feature}`, after = AFTER[key];
  let role = c.status === 'SUPPORTED' ? 'candidate' : 'experiment_only';
  if (after?.[0] === 'נחלש') role = 'experiment_only';
  if (c.feature === 'sacrifice_kept') role = 'not_implementable';
  rows.push({
    player: c.player, feature: c.feature, label: c.label, role, direction: c.diff > 0 ? 'prefer' : 'avoid',
    measured: { rate: c.rate, comparison_rate: c.comparison.rate, diff: c.diff, ci95: c.ci95, z: c.z, games: c.games, opportunities: c.opportunities, era_pool_rate: c.era_control?.rate ?? null, failed_checks: c.failed },
    falsification: after ? { result: after[0], note: after[1] } : null,
    detector: DEF[c.feature][0], relevance: DEF[c.feature][1],
    alternatives: 'כל שאר המסעים בטווח האיכות; ההעדפה משנה דירוג בלבד ולא פוסלת מסע',
    limiter: { quality_band_cp: 45, initial_weight_cp: role === 'candidate' ? 12 : 8, weight_status: 'ניחוש התחלתי, לא כויל', target: 'שיעור הבחירה בהזדמנויות צריך לנוע לעבר rate, לא ל־100%' },
    cancel_when: CANCEL,
  });
}
const era = { tal: ['1958–1969', 'הפרש ההצעה חזק רק בתקופה זו'], morphy: ['1848–1859', 'ניסוי בלבד'] };
const policy = {
  schema: 'veyra-legend-style-policy/0.1', status: 'PROPOSAL_NOT_RUN', base_commit: 'bdd46b0ee39fd2c19aac3a1c93227852661a7c80',
  target_engine: 'src/bot-engine.ts searchWithLimitsEnhanced (main.ts passes enhancedStrength:true)',
  separation: { strength: 'elo/depth/noise/randRate — לא משתנה', style: 'רק styleBonus בתוך הטווח', adaptation: 'התאמה לשחקן — שכבה נפרדת, כבויה במבחן הסגנון' },
  players: Object.fromEntries(PLAYERS.map((x) => x.id).map((p) => [p, { period_note: era[p] ?? null, preferences: rows.filter((r) => r.player === p) }])),
};
writeFileSync(OUT + 'bot-policy.spec.json', JSON.stringify(policy, null, 1));
const pct = (v) => (100 * v).toFixed(1) + '%';
let md = `# מדיניות בוט — הצעה לבדיקה של Codex (לא הורצה)

נוצר אוטומטית מ־evidence/claims.json. שום קוד מוצר לא שונה.

## מה יש היום במנוע
- המשחק החי קורא ל־\`searchWithLimitsEnhanced\` (\`src/main.ts\` שולח \`enhancedStrength:true\`).
- ספר, אקראיות וסגנון פועלים רק בתוך טווח של 45cp מהמסע הטוב ביותר.
- \`evaluateBotStyleBonus\` תלוי רק ב־\`style\` (attacking/tactical/positional/defensive/endgame). אין העדפה לפי שחקן.
- \`docs/LEGENDS_HISTORICAL_BOT_AUDIT_PLAN.md\` מציין \`styleProfile\` ל־Anand במנוע. ב־commit הבסיס אין \`styleProfile\` ב־\`bot-engine.ts\`, כלומר המסמך ישן בנקודה זו.
- Carlsen ו־Anand מוגדרים \`universal\`, ולכן מקבלים רק את הבונוסים הכלליים.

## כללים
1. סגנון משנה דירוג בתוך טווח האיכות בלבד. חוזק (Elo, עומק, רעש) נשאר כפי שהוא.
2. התאמה לשחקן היא שכבה נפרדת וכבויה במבחן הסגנון.
3. אין כלל שמחייב הקרבה. אין כלל שמונע מבוט "פוזיציוני" לתת מט.
4. ביטול העדפה: ${CANCEL.join('; ')}.
5. המשקלים (8–12cp) הם ניחוש התחלתי שלא כויל.

## העדפות לפי שחקן
`;
for (const p of PLAYERS.map((x) => x.id)) {
  const list = rows.filter((r) => r.player === p);
  md += `\n### ${p}\n`;
  if (!list.length) { md += 'אין ממצא שעבר את הסף. להשאיר את ההתנהגות הקיימת ולסמן "נתונים לא מספיקים לסגנון ייחודי".\n'; continue; }
  if (!list.some((r) => r.role === 'candidate')) md += 'אין מועמד מאושר. הכל לניסוי בלבד.\n\n';
  md += '| מאפיין | תפקיד | כיוון | שחקן מול יריבים | אחרי ניסיון הפרכה |\n|---|---|---|---|---|\n';
  for (const r of list) md += `| ${r.label} | ${r.role} | ${r.direction} | ${pct(r.measured.rate)} / ${pct(r.measured.comparison_rate)} | ${r.falsification ? r.falsification.result + ': ' + r.falsification.note : 'לא נבדק'} |\n`;
}
md += `
## מבחן עיוור (קריטריונים נעולים כאן, לפני כל הרצה) — NOT_RUN
- **זרועות:** A בוט קיים; B אותו בוט + מדיניות; C בסיס ניטרלי (\`style:'universal'\`). אותו Elo, עומק, תקציב צמתים, ספר וזרעי אקראיות.
- **עמדות:** blind-review/positions.jsonl (ממשחקי holdout; 24 העמדות שכבר חשופות בכל פרופיל הוחרגו).
- **מדדים:** top-1, top-3, התאמת סוג תכנית (המאפיינים למעלה), אובדן הערכה, טעויות טקטיות, חוקיות, זמן תגובה.
- **הצלחה (כולם):** top-1 של B לפחות +2 נקודות אחוז מעל A, עם רווח 95% מזווג (bootstrap לפי משחק) מעל אפס; top-3 לא יורד; שיעור המאפיין המועדף זז לעבר הערך ההיסטורי; אובדן הערכה חציוני לא עולה ביותר מ־10cp; טעויות ≥200cp לא עולות ביותר מ־1 נקודת אחוז; 0 מסעים לא חוקיים; p95 זמן לא עולה ביותר מ־10%.
- **כישלון:** כל תנאי שלא מתקיים. אין לשנות קריטריון או עמדות אחרי שראו תוצאה.
- **פער פתוח:** אובדן הערכה וטעויות טקטיות דורשים מנוע ייחוס חזק. בפרויקט MIT בלבד אין כזה כרגע, ולכן שני המדדים BLOCKED עד החלטה.
- **עוצמה סטטיסטית:** top-1 בהפרש 2 נקודות דורש אלפי עמדות לשחקן. אם יש פחות, התוצאה היא "לא הוכרע" ולא "נכשל".
`;
writeFileSync(OUT + 'bot-policy.md', md);
console.log(rows.length, 'prefs', rows.filter((r) => r.role === 'candidate').map((r) => r.player + ':' + r.feature).join(' '));
