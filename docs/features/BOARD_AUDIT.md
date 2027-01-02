# Board and endgame work
Base 09c857b. Preserve existing tests, standard artwork, themes, course content, player progress and open PRs. Only isolated small fixes are approved for merge.

|ID|State|Dependency|Scope and reason|Risk and acceptance evidence|
|---|---|---|---|---|
|B01|VERIFIED|—|Trace MateCourse and PuzzleBoard after g7g5. Audit other writers.|Distinguish remounts from a reversed position transition using real input and board traces.|
|B02|VERIFIED|B01|Single update for mate progress and shared position reconciliation.|Check own move, reply, retries, keyboard and stale frames.|
|B03|VERIFIED|B02|Remove overlapping updates in interactive views.|Preserve orientation, hidden pieces and turn handling. Verify in Chromium.|
|B04|VERIFIED|B02|Legal moves and captures on interactive boards.|Test pinned pieces, promotion, en passant and clearing. Preserve hidden answers.|
|B05|VERIFIED|B03,B04|BOARD_STANDARD.md and repository guidance.|Audit every board and document exclusions.|
|E01|NOT_STARTED|B05|Expand endgame practice via existing Chessy game flow.|Check both sides and objective handling. Keep course generation separate.|
|E02|NOT_STARTED|E01|Original positions with evidence, no paid database.|Check reachability, variety and goal, label unproven outcomes.|
|E03|NOT_STARTED|E02|Scoped repetition from completed practice.|Avoid shared progress and false credit.|
|QA01|NOT_STARTED|B05,E03|Regression, review, release and opening follow-up.|Check clean diffs, test results and branch dependencies.|

## Findings on main
- In MateCourse the native callback committed the full move history before scheduling the pending reply. The first g7g5 in the five-move exercise produced three successive placements of the defending king, h1 → h2 → h1. The host and instance stayed fixed. The baseline failed with 10 backwards frame steps in 77 samples. The clip shows the same symptom one rank higher later in the line. One commit now carries the pending reply with the history.
- LearnBoard previously had three owners writing positions in endgame practice. The bot callback, the player's zero-delay timer and the FEN effect could all enqueue work. The effect now owns the position. Shared PuzzleBoard starts at the exercise position, reconciles once and takes promotions from the parent verdict.
- Common adapter coverage on main includes play against bots, review and opening quizzes in main.ts, learning, puzzle streak, personal puzzles, Rush, mate, bot course boards, home, legends, self-analysis, and the daily mini board. Daily preview now reuses its instance. The blindfold overlay handles its own input with the same dot and capture convention, preserving concealed material. Static diagrams permit selection but do not submit moves.
- Custom boards on unmerged branches require separate checks. This patch changes no course content, engine or artwork. The 12 constructor sites on main were inspected statically. Representative workflows were exercised in a browser. No claim of physical-device testing or manual coverage of every page.

## Reproduction
Build using npm run build. Start node scripts/local-preview.mjs --port 4217 and set REVIEW_PORT=4217, CHROMIUM to a local Chromium executable and REACT_UMD_DIR to local React 18 UMD packages. Run scripts/check-mate-motion.py, scripts/check-board-targets.py and scripts/check-mate-browser.py with Python and Playwright. Run node --test scripts/check-mate-path.mjs scripts/check-board-controller.mjs, npm run check:learn-path, npm run check:board-assets and npm run check.

## Local results
- 13/13 Node tests passed. Both motion runs passed 5/5 at 1080 and 5/5 at 390, including drag, tap and click. Zero reverse frames after the fix. The original reduced-motion test passed at both widths including resume, stalemate, hints and the five-move line. A corrupt table was rejected.
- Target tests passed at both widths on a live mate board and an inspect-only diagram including capture, en passant and cancellation. The blindfold, board artwork, daily review, six textbook positions, 24 endgame launch links, learning path, type and cache checks passed.
- Three-way file comparison of all modified tracked files against the existing opening/vision stack found no textual conflicts. This is a compatibility check, not an integration run.

## Follow-up on rapid switching
The endgame picker exposed a change of side during a pending board turn. The last request was ignored when it matched the old, still visible side. The controller now receives the latest request through completion. A deterministic regression test and two Chromium runs comparing a1 with a8 passed. Node results are now 14/14. One loaded run of the new motion probe ended its fixed 1270 ms window before a slow drag had finished (zero reverse frames but insufficient travel). The probe now tracks through the entire reply. With unchanged displacement and reversal assertions it passed all ten rounds, travelling 70.8 px at 1080 and 39 px at 390. Both target probes passed again.
