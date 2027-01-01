# מה הרעיון? (מחקר, לא למזג)

רשת נוירונים קטנה שלמדה רק ממשחקי טל, ושיעורים מהמשחקים של הלומד. לא משנה קוד מוצר.

## הרצה מהשורש
```
cd research/course-system/tal-net && cargo test --release
RUSTFLAGS="-C target-cpu=native" cargo build --release
DROP=0.45 DECAY=0.3 ./target/release/talnet train ../../../Tal.pgn Tal ../work/tal.bin 40
./target/release/talnet eval ../work/tal.bin ../../../Tal.pgn Tal ../work/test.jsonl
rustc --edition 2021 --target wasm32-unknown-unknown --crate-type cdylib --crate-name talnet -C opt-level=3 -C panic=abort -C strip=symbols src/lib.rs -o ../work/talnet.wasm
cd ../../.. && node research/course-system/scripts/parity.mjs
node research/course-system/scripts/build-idea.mjs 30
node research/course-system/scripts/test-idea.mjs
```
למדידת הבוט של היום: מקמפלים את `src/bot-engine.ts` ו-`src/bot-time.ts` אל `work/botjs`, ואז `scripts/measure-bots.mjs 300 0 1`.

## נתונים
- חלוקה לפי משחקים: כל משחק עשירי = מבחן (אותו כלל כמו הבוט באתר), כל משחק עם אינדקס 5 = אימות, השאר אימון.
- `work/` ו-`dist/` לא נכנסים ל-git. שם נמצאים השיעורים שנבנו ממשחקים אישיים.

## מגבלות
- המנוע רדוד; הוא קובע אם מסע תקין ומה ה"למה", והוא יכול לטעות.
- הרשת למדה ממשחקים של אמני שחמט. בעמדות של מתחילים הניבוי שלה פחות אמין.

## Dec 31 2026 – the "method" build

Three piles by game number: train 70%, practice 20% (`%10` = 0 or 5), sealed vault 10% (`%10` = 7, four envelopes).

    (cd tal-net && cargo build --release)
    sh scripts/make-bot.sh ../../Tal.pgn Tal work/tal/full       # one player, end to end
    sh scripts/pretrain.sh work/pre                              # optional start from the OTHER players
    KEEP=0.5 INIT=work/pre/others.bin LR=0.0004 FIXDECAY=0.05 sh scripts/make-bot.sh ../../Tal.pgn Tal work/tal/p50

Numbers and limits: RESULTS-METHOD.md. Not wired into the browser pages yet.
