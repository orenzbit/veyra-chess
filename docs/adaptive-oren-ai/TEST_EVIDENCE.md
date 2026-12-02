# Phase 1 test evidence

Working instructions read from PR 175 at cf80e298ee03f3aa079e7cfe9cf34c4b4fe85f34. Reviewed main 9259c49, PR 173 at 75d4815, PR 174 at 9ba4e60. Test worktrees are separate from the implementation worktree.

At the PR 173 baseline, scripts/check-first-personal-bot-real-games.mjs reads actual PGNs, synthesizes move classifications, replaces fetch with an in-memory fixture and caps play at 100 plies. Passing this test alone does not establish completion of a game or server persistence. The previously reported 176,585-byte payload was a historical observation.
