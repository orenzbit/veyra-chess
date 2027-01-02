# Legal move targets across interactive boards

## Evidence and scope

Inventory checked on 2026-12-27 before implementation:

- The opening study implementation in `src/study-board.ts` computes `Chess.moves({verbose:true})` from its current FEN and exposes targets only after a piece is selected. Empty targets use a centered translucent dark green dot (`#16392959`); occupied targets use a translucent dark green ring (`#15322665`). This file is explicitly out of scope for edits.
- `src/opening-board-input.ts` validates quiz moves against `hooks.getState().fen`; its standard cm-chessboard configuration currently adds only the optional promotion dialog.
- cm-chessboard exposes `moveInputStarted`, `moveInputCanceled`, `moveInputFinished`, `positionChanged`, and orientation-aware `view.squareToPoint()`. Its vendored marker sprite is absent, so a marker sprite extension would make an unavailable asset request. The scoped implementation will draw the same two study marker shapes directly in the board SVG and use live FEN callbacks.
- Interactive standard boards found: bot play and opening quiz in `src/main.ts`; editable review position in `src/main.ts`; learn opening/endgame/mistake practice in `src/learn-page.ts`; bot course `CourseBoard` in `src/bot-courses-ui.ts`; shared puzzle board in `src/puzzle/board-view.ts`; daily puzzle board in `src/puzzle-page.ts`.
- Additional interactive paths found in review: opening quiz keyboard selection in `src/opening-board-input.ts`, and the blindfold page's separate pointer/keyboard grid in `src/blindfold-page.ts`. Blindfold's standard cm-chessboard is display-only. Its custom legal targets must not reveal hidden piece locations; capture rings can identify only target pieces still present in the current display FEN.
- Passive or read-only standard boards: home preview, course/legend replay, analyze-yourself, daily report and bot-versus-bot boards. The custom free study board already computes legal target/capture markup itself. These remain unchanged.
- Puzzle boards must preserve existing coach marks, hint arrows, promotion controls, and their lock gate. The board marker callback will use the current full legal move list, not puzzle solution moves.

## Plan and acceptance evidence

| ID | Task and reason | Files / dependencies | Must preserve and risks | Success check / evidence | Status |
|---|---|---|---|---|---|
| LT-1 | Implement one reusable, lifecycle-safe legal-target controller so all views render the same study markers from the active live FEN. | New `src/legal-targets.ts`; independent | No board palette/piece/animation changes; clear stale targets after state/orientation changes; avoid vendor modifications. Main risk is input event ordering on click-to-move and drag/touch. | Scoped unit test proves legal empty/capture targets, promotion de-duplication, en passant, castling, disabled states, stale-state clearing and orientation mapping. | VERIFIED |
| LT-2 | Integrate targets only on user-play board instances, including keyboard and blindfold custom input, using each path's existing live refs/state gate. | `src/main.ts`, `src/learn-page.ts`, `src/bot-courses-ui.ts`, `src/opening-board-input.ts`, `src/puzzle/board-view.ts`, `src/puzzle-page.ts`, `src/blindfold-page.ts`, `public/styles.css`; depends LT-1 | Keep bot turn gate, coach markup, puzzle locks/promotions, course overlays, keyboard selection, blindfold masking and existing move validation intact. | TypeScript compiler and focused learn/puzzle/blindfold checks confirm intended behavior and no leaks. | VERIFIED |
| LT-3 | Add scoped regression tests and review event/lifecycle edge cases. | New `scripts/check-legal-targets.mjs`; depends LT-1 and LT-2 | Do not alter existing test files or package scripts/config. | Run the new test, `npx tsc -p tsconfig.json --noEmit`, and focused local checks; record exact output and any untested browser cases below. | VERIFIED |

## Decisions

- Reuse the study's exact marker fill colors and geometry, with SVG circles sized from the actual board squares. Use the current application chess rules implementation as the sole legality source.
- Show all legal targets (not just a trained line's expected move), deduplicating promotion destinations. En passant is an empty target and therefore gets a dot; castling destinations come from the rules engine.
- Markers appear on pointer or keyboard selection and drag start, then clear on attempted/cancelled/completed moves, board position/orientation change, input disable, or board destruction.
- The opening keyboard overlay uses the same marker colors/shapes and clears its selected targets when pointer input takes over. Repeated quiz-input setup updates the live hook binding instead of retaining a previous closure.
- Blindfold capture rings depend only on a piece visible in the display FEN; hidden capture targets keep the ordinary empty-square dot so marker shape does not expose hidden occupancy.
- The marker controller preserves artwork, move validation, engine choices and the board palette. The separate motion changes in this PR are documented in PersonalOpenings.md.

## Execution record

The integrated marker controller passed all 29 assertions in `node scripts/check-legal-targets.mjs`, including pinned pieces, both castling directions, en passant, promotion and hidden captures. The first blindfold integration broke the existing legal-move source check. The final code uses the canonical game's move list and the visibility rules, which also works at levels that hide both kings.

Integration review corrected the review board's placement-only FEN, duplicate registration on Learn quiz boards and geometry on resize. `scripts/check-board-motion.py` runs Chromium against the built app and exercises both review colors, keyboard, and the production course and puzzle board components with deterministic input gates. `scripts/check-imported-browser.py` checks the bot board in an actual study game. The daily puzzle and Learn paths also passed the repository regression checks. No physical device testing was performed.
