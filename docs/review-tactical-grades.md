# Review scores and tactical explanations

| ID | Depends on | Status | Change and risk | Evidence |
| --- | --- | --- | --- | --- |
| R1 | – | VERIFIED | Reproduce the review from the first known position without guessing the opening. | The worker reproduced the five reported percentages. The test fixture starts just before 5...Nxe4. |
| R2 | R1 | VERIFIED | Show the engine score from White's perspective in the review and coach. Keep probabilities separate. | Formatter tests cover signed scores, large advantages, absent values and forced mates. |
| R3 | R1 | VERIFIED | Adjust borderline grades in the shared classifier. Preserve book, forced moves, mate, Great, Brilliant, accuracy and rating formulas. | Test both colours and compare against the CI reference set. |
| R4 | R1 | VERIFIED | Show concrete effects of moves and conditional knight forks in the coach. Avoid claiming a forced capture when the opponent can defend. | Play through each legal answer to the check, including a counterexample with a rook defence. |
| R5 | R2–R4 | VERIFIED | Check display, regressions and repeatability in the built site. Avoid changes to saved games. | Run the commands below and inspect the Hebrew score and explanation in Chromium. |

## Decisions

The worker returns centipawns and a sigmoid win estimate. The old score pill linearly scaled a percentage into the range −5 to +5. The review and coach now display the signed centipawn value divided by 100. A legacy result with no score shows a dash.

The grade thresholds are a Veyra heuristic. The engine, its search budget and the win curve stay unchanged. Only ordinary, finite scores qualify for these adjustments.

- When the mover starts at 10% or less and ends at 5% or less, a loss of at least 300 centipawns counts as a mistake if a checking knight fork wins material against the moved queen or rook. At this end of the curve even a serious error can have a tiny probability cost.
- A loss of 10 to under 15 percentage points with at least two thirds of the winning chances remaining and less than 300 centipawns lost is an inaccuracy. The separate missed-win rules continue to apply.

The coach verifies the immediate fork and capture in legal play. It considers the material offered and an immediate recapture. This is a short tactical example. The defender can choose another line before entering the trap. The coach checks the preferred alternative on the original board and the reply on the board after the played move. There is no automatic Great or Brilliant award for a tactic.

## Investigation

The first classifier revision treated a 300-centipawn loss near zero as sufficient. It changed seven grades in the CI set and reduced severity agreement from 1,440 to 1,438 out of 1,725. The three newly incorrect cases were Kxh6, Rxd5 and Rh1. They are now regression tests against the real worker. Requiring a concrete fork in the low-probability case protects those positions.

| Move | Old score pill | Worker score | Previous grade | Revised grade | Board evidence |
| --- | --- | --- | --- | --- | --- |
| 5...Nxe4 | −2.95 | −3.68 | Best | Best | Attacks the queen on c3. The next alternative is within 3 percentage points. |
| 6...Bb4 | −1.75 | −1.99 | Mistake | Brilliant | 7.Qxb4 Nxc2+ 8.Kd1 Nxb4. White can decline with 7.Bd3. |
| 9...Bxh3 | −3.54 | −4.79 | Best | Best | 10.gxh3 doubles the h-pawns. 10.Bb2 attacks the knight on d4. |
| 10...c5 | −3.01 | −3.79 | Mistake | Inaccuracy | Supports the knight on d4. The worker prefers Qf6, attacking f2. |
| 12.Qe3 | −4.81 | −10.78 | Good | Mistake | 12...Nxc2+ 13.Kd1 Nxe3+ wins the queen. The engine also sees Qh4+. |

A separate local Stockfish 15.1 check at depth 17 preferred 6...d5 to 6...Bb4 and 10...Qh4 to 10...c5. This check is independent of the shipped engine. The comparison service's search settings and grading rules are unknown.

## Verification log

| Check | Result |
| --- | --- |
| Dedicated worker, grade and coach tests | 12 passed, 0 failed in each of five runs |
| Existing review determinism suite | Passed including five identical demo runs, 11 explanation, 50 coach wording, 33 review and 8 arrow checks |
| Daily, practice, result, controls and mistake-review test run | 14 passed, 0 failed under the Node test runner |
| Build, TypeScript, decisive moments and weekly report | Passed |
| Chromium with the local preview account and real worker | Verified the five score pills, grades, coach lines, RTL ordering, two breakdowns and mobile card width |
| CI reference set, 24 games | Severity agreement 1,440 → 1,441 of 1,725. Exact labels 638 → 639 of 1,527. Accuracy and ratings unchanged in all games. |

The two changed grades in the reference set were analyzer-025 35...Re8 and analyzer-073 27.Be2. Both moved from mistake to inaccuracy. Re8 now agrees with the reference. The reference grades Be2 as a miss. The sample does not establish parity with any external service.

The browser test used a legal reconstructed opening to reach the same board. Only the positions from 5...Nxe4 onward are evidence for the reported cases. No live account or hosted service was tested.

## Reproduction

Run `node scripts/check-review-tactics.mjs` from the repository root. The fixture and engine harness live in the test. Run `npm run build`, `npm run check` and `npm run check:review-determinism` for integration coverage.

Run `node scripts/review-benchmark.mjs --subset ci --out /tmp/before.json` on the parent and repeat with `/tmp/after.json` on this revision. Then run `node scripts/compare-review-benchmark.mjs --base /tmp/before.json --pr /tmp/after.json`.

## Fork sacrifices
B1 VERIFIED. The 1% cutoff skipped the offered bishop despite a legal fork.
B2 VERIFIED after B1. Verify every capture in review-metrics and keep the normal grade if one escapes. Preserve search, numeric scores and ordinary sacrifices.
B3 VERIFIED after B2. Check both colours, negative cases, existing fixtures and the review screen.

The additional Brilliant rule applies to both colours. A sacrifice worth at least two pawns must draw a queen or rook to a square where a checking knight fork wins material against every legal check evasion. An alternative capture that escapes, or a simple immediate recapture, disqualifies this bonus. The existing near-best rule remains independent.

For the bonus the mover must retain at least two thirds of the win estimate, lose under 15 percentage points and under 300 centipawns, and start below 90%. These are grading choices. The score, best line and accuracy remain engine-derived. The first test exposed a missing alternative in the Brilliant explanation. The coach now shows both the trap and the engine preference.

A board-only scan of all 1,725 plies in the 24 CI games found zero qualifying fork offers. The positive fixture and its colour reflection are separate. Chromium confirmed the Brilliant label with −1.99 and the d5 alternative on the reconstructed game.

B4 VERIFIED. For a Brilliant offer the coach checks whether accepting it allows immediate mate. The worker returned Brilliant and e6 in the Qxc2 fixture. The coach verified Bxc2 Bxf7# and the c4–f7 block. Removing the knight eliminates the mate explanation. The final targeted run passed 15 tests with zero failures. TypeScript passed.
