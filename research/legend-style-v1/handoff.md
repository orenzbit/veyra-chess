# מסירה ל־Codex

## מה לבדוק (בסדר הזה)
1. שחזור: הפקודות ב־README.md על שיבוט נקי. להשוות ל־game-ledger.csv, ל־evidence/ ול־profiles/.
2. לנסות להפיל את שלושת המועמדים: tal:offer, karpov:offer, nakamura:king_center. "offer" כולל גם השארת כלי תלוי, לא רק הקרבה מכוונת.
3. שיעור טל: להריץ מנוע מאושר על שלוש ההחלטות ועל 23.a3 / 23.Bxa7.
4. מבחן עיוור: blind-review/README.md.

## נקודות אינטגרציה
- `src/main.ts` קורא ל־chooseBotMove עם `enhancedStrength:true` (בוטים מסוג Oren+ ו־adaptive הולכים בנתיב אחר).
- `src/bot-engine.ts`: טווח איכות `band = 45`; בונוס סגנון לפי `style` בלבד.
- העדפה חדשה צריכה גלאי לכל מאפיין (bot-policy.spec.json → detector, cancel_when).

## ממצאים בקוד הקיים (לא תוקנו)
- `matchesPlayerName` מחמיץ "Kasparov, Gary": 1,563 משחקים. רשומים 238 משחקים לפרופיל; במחקר 1,271 משחקי אימון.
- פרופיל Capablanca נבנה בסקריפט v3 בלי סינון משחקים מהירים וסימולטניים.
- ב־karpov, kasparov, polgarj ה־sourceSha256 בפרופיל שונה מהקובץ הנוכחי.
- בפרופילים חשופות 24 עמדות holdout עם המסע ההיסטורי.
- docs/LEGENDS_HISTORICAL_BOT_AUDIT_PLAN.md מזכיר `styleProfile` שלא קיים ב־bot-engine.ts ב־commit הבסיס.

## מה לא נעשה
אין ניתוח מנוע, אין הרצת בוט מול בוט, אין Push, אין API בתשלום, אין ביקורת בלתי תלויה.
