# D1 · תזמון ניתוח משחקים בשרת

ממומשים מקומית: תזמון, מקורות ציבוריים, שמירה והגדרות/דוח למשתמש מחובר. התכונה כבויה כברירת מחדל. לא בוצעו פריסה, שינוי במסד נתונים חי או בקשת רשת.

## התנהגות
- netlify/functions/daily-analysis-scheduled.mjs מתוזמן כל חמש דקות. הוא פונה רק לנתיב הרקע באתר המוגדר, ב־HTTPS עם חתימת HMAC. netlify/functions/daily-analysis-background.mjs מקבל POST חתום בטווח שתי דקות. תוכן הבקשה אינו קובע משתמשים או זמנים. חתימה תקפה עשויה להישלח שוב בתוך החלון. הגנת הכפילויות נמצאת במסד.
- lib/daily-analysis-runner.mjs משתמש ברשומת הצטרפות לכל משתמש, באזור זמן IANA ובשעה מקומית. השעה היא סף, לא התחייבות להפעלה באותה דקה. אחרי מעבר שעון שמדלג על השעה, הריצה מתחילה בבדיקה הקרובה. כששעה חוזרת, התאריך שכבר פורסם לא מתקדם פעמיים.
- עד 25 משתמשים בסבב עם רוטציה. יום אחד לכל משתמש לפי התאריך הראשון שטרם הושלם. בדיקה חוזרת למשחקים מאוחרים מוגבלת ליום האחרון שהגיע זמנו, פעם בשעה. הגבלה זו אינה מעכבת יום חדש. חלון עבודה מוצע של עשר דקות, נעילה ל־12 דקות והמשך מהמשחק השמור האחרון. משחק ארוך במיוחד שנקטע ינותח שוב מהתחלה.
- [סכמת ייחוס](daily-analysis-store.sql) מיועדת לביקורת בלבד ואינה מיגרציה אוטומטית. PostgreSQL שומר כל משחק בנפרד. פרסום הדוח וקידום הסמן הם פעולה אטומית. הנעילה משויכת למשתמש, לעבודה וליום. שינוי הגדרות או ביטול הצטרפות פוסלים את אסימון העובד. התוצאות אינן כוללות PGN גולמי. מחיקת חשבון מוחקת את הרשומות התלויות. `daily_analysis_user` derives ownership from `auth.uid()` for settings and report access.
- `/.netlify/functions/daily-analysis?action=state` returns the caller's settings and latest report. `POST ?action=settings` accepts `{enabled,timezoneId,atTime}`; disabling cancels active work. Both require a live signed-in session and `DAILY_ANALYSIS_ENABLED=true`.
- The worker reads linked `user_app_state.data.usernames` for Chess.com and Lichess. It fetches Chess.com monthly archives and paginated Lichess NDJSON over fixed HTTPS hosts, rejects redirects and malformed names, and only publishes complete provider responses. Missing linked accounts leave the day pending. Provider errors leave the day pending.
- Report decisions include the position FEN, played move in SAN/LAN and UCI, Chessy recommendation and white centipawn score. `sources` maps each opaque fingerprint to provider, player color and a safely constructed public game URL. Raw PGN is used in memory and not persisted.
- סיכום הריצה כולל ספירות בלבד. יש לעקוב אחרי failed, deferred וימי פיגור. יש לבדוק בחשבון הענן את מגבלות התוכנית ואת עלות התדירות לפני הפעלה.

## תלויות שעדיין מונעות הפעלה
1. נדרשת ביקורת ואישור נפרד להתקנת הסכמה. השרת צריך SUPABASE_URL, מפתח שרת ומפתח anon דרך הגדרות Netlify. טבלאות התוצאות והנעילה אינן נגישות ל־anon או authenticated. ה־RPC למשתמש משתמש ב־JWT הקיים ו־auth.uid; אין לקבל owner מהלקוח. ברירת המחדל enabled=false.
2. עדיין נדרשת התקנה ובדיקת הסכמה ב־Supabase בפועל. לא נבדקו הרשאות PostgREST/Netlify בענן, מחיקה ושימור מידע, עומס או 72 שעות עבודה.
3. רק לאחר אישור, הפעלה דורשת DAILY_ANALYSIS_ENABLED=true, סוד עצמאי אקראי DAILY_ANALYSIS_JOB_SECRET באורך 32 תווים לפחות ו־URL של האתר. כיבוי הדגל עוצר הזנקות חדשות. לביטול עבודה פעילה יש לבטל את הצטרפות המשתמש במסד.
4. לפני הכרזה על השלמה נדרשות בדיקת Netlify ו־PostgREST, בדיקת התאוששות אחרי הפסקת תהליך ממשית, מדידת עומס, ניהול מחיקה ושימור מידע והרצה ללא דפדפן במשך 72 שעות.

## אימות מקומי
- node scripts/check-daily-analysis.mjs עבר 7 מתוך 7.
- node scripts/check-daily-scheduler.mjs עבר 10 מתוך 10. הסכמה הופעלה ב־PGlite מקומי עם תפקידי בדיקה. מקור המשחקים, HTTP והשעונים הודמו. בדיקה אחת משלבת את מנוע Chessy האמיתי עם אחסון SQL.
- node scripts/check-daily-analysis-providers.mjs עבר 6 מתוך 6: fixtures לשני הספקים, כשל מקור, מניעת host injection, session scope ובידוד reports עם SQL RPC ו־auth.uid.

- The state response includes the server-authenticated ownerId so training can reject a report if a second tab changed accounts.
