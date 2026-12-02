# Phase 1 test evidence

Working instructions read from PR 175 at cf80e298ee03f3aa079e7cfe9cf34c4b4fe85f34. Reviewed main 9259c49, PR 173 at 75d4815, PR 174 at 9ba4e60. Test worktrees are separate from the implementation worktree.

At the PR 173 baseline, scripts/check-first-personal-bot-real-games.mjs reads actual PGNs, synthesizes move classifications, replaces fetch with an in-memory fixture and caps play at 100 plies. Passing this test alone does not establish completion of a game or server persistence. The previously reported 176,585-byte payload was a historical observation.

## Independent gate runs on 2026-12-02

- GitHub reported passing baseline typecheck and product checks for [173](https://github.com/orenzbit/veyra-chess/actions/runs/46865483033/job/143405609472) and [174](https://github.com/orenzbit/veyra-chess/actions/runs/46930623000/job/143637929501).
- Baseline 75d4815 passed npm run build and the eight check-evolution-features scenarios. The 45-game in-memory storage fixture measured 187,387 bytes inline and 56,143 bytes reference-only in this run. Its two games ended at 49 and 68 plies. The PGNs were real and annotations synthetic.
- npm run check:release stopped at the unchanged blindfold copy timing assertion. The initial attempt took 340 ms and a standalone rerun under concurrent load took 316 ms against the 250 ms limit. Keep the timing failures visible until a clean rerun.
- Independently applied the proposed 20261202193000 archive migration to a fresh database on local PostgreSQL 17.9. Applied it twice, running scripts/fixtures/supabase/verify-evolution-learning-archive.sql after each application. Both runs passed 500 synthetic rows, duplicate preservation, invalid-row rejection, table grants and RLS checks. These checks do not exercise HTTP or sign-in.
- Independent paired-history experiment on baseline 75d4815. Selected two sets of four legal repository PGNs with different recorded first moves as White. Built two personal models through ingestDnaScanIntoEvolutionState, evaluated chooseAdaptiveBotMove on the same starting FEN with the same RNG, and asserted that each selected its own history's opening move. Both passed before and after JSON round trip. Using one model with RNG seed 29 against a seeded random legal opponent resulted in a terminal draw playing White (347 plies) and checkmate playing Black (96 plies). This verifies behavior at the model boundary; separate browser and server checks cover the user-facing flow.
- Same-month 100-game fixture on baseline reached 63,781 bytes for serialized state with its active snapshot unchanged.

The completed baseline storage run reached 99,420 bytes for 500 archived games and passed its full pagination and equality checks. Its storage transport was in memory. Running node scripts/check-blindfold-endings.mjs separately after the competing runs finished passed at 71 ms for the same 200-ply copy with the original 250 ms threshold.
