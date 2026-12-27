# מחקר סגנון שחקני עבר — legend-style-v1

מחקר, תכנון וביקורת בלבד. שום קוד מוצר, נתון מקור או פרופיל בוט לא שונה.
Commit בסיס: `bdd46b0ee39fd2c19aac3a1c93227852661a7c80` · Node v22.24.0 · אין תלויות חדשות.

## מה לקרוא קודם
1. [REPORT.md](REPORT.md) — סיכום ומסקנות
2. [lessons/tal.md](lessons/tal.md) — שיעור הינשוף המלא
3. [bot-policy.md](bot-policy.md) — מה להציע לבוט, ואיך לבדוק
4. [handoff.md](handoff.md) — ל־Codex

## מפת קבצים
| נתיב | תוכן |
|---|---|
| manifest.csv, game-ledger.csv, coverage.md | מקורות, שורה לכל רשומה, התאמת מספרים |
| criteria.md | כללי ההכרעה, ננעלו לפני התוצאות |
| profiles/ | 12 פרופילים (md + json) עם דוגמאות ודוגמאות נגד |
| evidence/ | ממצאים, ניסיון הפרכה, התאמה, פתרון סיום |
| bot-policy.md, bot-policy.spec.json | מדיניות בוט ומפרט נתונים |
| lessons/ | 12 תוכניות קורס, שיעור טל, מבחן ותשובות בנפרד |
| sources.md | שכבות ראיה ומגבלות |
| blind-review/ | 4,586 עמדות holdout; תשובות ב־vault/ |
| scripts/, tests/ | שחזור ובדיקות |

## שחזור
מתוך התיקייה, על שיבוט נקי של הריפו ב־commit הבסיס:
```bash
node scripts/01-parse.mjs 0 2 & node scripts/01-parse.mjs 1 2; wait
node scripts/02-ledger.mjs
node scripts/03-features.mjs
node --max-old-space-size=7000 scripts/04-profiles.mjs
node --max-old-space-size=7000 scripts/05-falsify.mjs
node scripts/06-policy.mjs
node scripts/07-find-transfer.mjs
node scripts/08-lesson.mjs
node scripts/09-courses.mjs
node scripts/10-kpk.mjs
node scripts/11-blind.mjs
node tests/run.mjs && node tests/run-extra.mjs
```
work/ הוא תוצרי ביניים (מעל 100MB) ואינו בחבילה. 07 עוצר אחרי 6 מועמדים או 420 שניות, ולכן במחשב איטי מאוד ייתכנו פחות מועמדים.
