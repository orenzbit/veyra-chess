# Veyra Research V2: מסירה (2026-12-27)

## מה להשתמש עכשיו
| קובץ | מה יש בו | מצב |
|---|---|---|
| players/tal/positions.json | 443 עמדות ממקור CC0 | נבדקו במנוע רדוד |
| players/tal/exercises.json | 44 תרגילים, 100 ניחושי מהלך | טיוטה |
| players/tal/exams.json | מבחן ביניים ומבחן סופי, 5 שאלות כל אחד | טיוטה, קטן מהיעד |
| players/tal/model-games.json | 90 משחקים | ללא פרשנות כתובה |
| players/tal/lessons.json | שיעור אחד מתוקן | טיוטה |
| players/tal/owl-messages.json | 17 סוגי תגובה, עברית ואנגלית | טיוטה |
| coach/ | מאמן ללא AI: 23 שיעורים על לוח, וניתוח מסע חי (`coach/README.md`) | אב־טיפוס |
| concepts/*.json | 134 מושגים בעברית ובאנגלית, 69 גלאים, גרף תלויות | טיוטה, לא עבר עריכת מומחה |
| learning/*.json | 14 כללי התאמה, שליטה, חזרה מרווחת, קושי, הערכה | לא נבדקו על לומדים |
| players/tal/style-features.json | 14 מדידות ו־17 נושאים ללא מדידה | המקור לא מורשה |

## מה Codex צריך לדעת
1. אוסף ה־CC0 אושר על ידי הבעלים (2026-12-26). לשלב רק תוכן עם `source_license: CC0-1.0`. מדדי הסגנון (`UNVERIFIED`) לא לשילוב במוצר לפני החלטת הבעלים.
2. `explanation_*` ו־`question_*` נוצרו מתבנית מתוך נתוני מנוע. הם דורשים עריכה לימודית.
3. `dataset_split: exam_reserve` לא יופיע בשיעור או בתרגול.
4. `ENGINE_AGREES` אינו הוכחה. Chessy מגיע לעומק של כ־5 עד 7.
5. `apparent_offer_tactically_covered` אינו הקרבה. לא להציג ככזו.
6. לא שונה קוד מוצר, לא נתונים קיימים ולא בדיקות קיימות. לא בוצעו Merge או Deploy. המחקר נדחף לענף נפרד ול־PR בטיוטה לבקשת הבעלים (D7). **לא למזג.**

## שילוב מפת המושגים
- `examples.correct.status`: `ENGINE_AGREES` או `BOARD_PATTERN_ONLY`. את השני לא להציג כדוגמה טובה.
- `examples.counter_status: NOT_AUTHORED`: אין דוגמאות נגדיות באף מושג.
- גלאי מזהה תבנית על הלוח, לא איכות מהלך. לא להשתמש בו לבדו כדי לשבח או לתקן משתמש.
- `mastery.enough_items: false` ברוב המושגים: אין מספיק תרגילים למדוד שליטה.

## שילוב כללי ההתאמה
- להשתמש בקוד הקיים: `learning-history.ts`, `mistake-review.ts`, `evolution-store.ts`. לא לבנות מתזמן חזרות שלישי.
- כללי משחק מחושבים רק על משחקים עם `split = "train"`.
- R05–R08 דורשים שתרגילי Tal יישמרו כ־`puzzle` עם `topic = "tal:<category>"`.
- בקוד הקיים, `weaknessCounts >= 2` נחשב "חולשה חוזרת" בלי לספור הזדמנויות. זה חלש מהדרישה במשימה. לא שיניתי.
- לא מצאתי אחסון ליעדי המשתמש, להצלחה בחישוב ולהצלחה בזיכרון.

## שחזור
מתוך שורש הריפו, `cd research/veyra-research-v2`. נדרש שקיים `research/legend-style-v1`.
`node scripts/04-intake-cc0.mjs` → `05-mine.mjs 0 1` → איחוד ל־work/mine.jsonl (שורה ייחודית לכל game_id+ply) → `06-confirm.mjs 0 2` ו־`1 2` → `08-unique.mjs` (0,1) → `10-material.mjs` → `07-traits.mjs` → `09-build.mjs` → `12-recheck.mjs` (0,1) → `09-build.mjs` → `13-content.mjs` → `15-learning.mjs` → `16-rules-test.mjs` → `18-concepts.mjs` → `17-detector-tests.mjs` → `14-validate.mjs`.
תיקיית work/ לא נכללת ב־ZIP, ויש לבנות אותה מחדש. המנוע לא נבדק לדטרמיניזם, ולכן ספירות עשויות להשתנות מעט.
