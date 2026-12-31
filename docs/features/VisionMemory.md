# Vision memory catalog

The `memoryDeck` export remains the original 18 entries so existing checks and saved indexes keep their meaning. The UI can use `fullMemoryDeck`, which starts with those same 18 entries and appends generated original positions. Each entry keeps the established `{ fen, tip: [he, en] }` shape.

The generated catalog is built by `scripts/build-vision-memory.mjs` from deterministic simulated legal games starting at the standard position. The builder produces 15 distinct snapshots for every piece count from 3 through 32 and appends them in ascending piece count. Tips identify a specific piece and square plus both king squares in Hebrew and English.

Replay paths stay in `scripts/fixtures/vision-paths.json` rather than the production data. The deck check replays every generated path with the local MIT `chess-compat.js` rules layer and compares the resulting FEN with the exported snapshot. The builder rejects terminal snapshots and deduplicates board layouts.

`memoryTiming(fen)` returns recommended `{ view, reply }` seconds. Viewing scales from 8 to 30 seconds and reply time from 15 to 58 seconds across the 3–32 piece range. Both values fit the existing 5–180 second controls.

Run the expanded-deck validation after the app build with `node scripts/check-vision-deck.mjs`. The check validates deck uniqueness, replay legality, piece-count coverage, bilingual tip shape, timing bounds, and the 100-question square round.
