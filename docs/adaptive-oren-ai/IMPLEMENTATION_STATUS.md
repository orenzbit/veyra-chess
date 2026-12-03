# Adaptive Oren AI implementation status

Review date 2026-12-02. Phase 1 is IN_PROGRESS. The acceptance gate requires a saved DNA report, a confirmed private server snapshot, a fresh authenticated read and terminal games in both colors.

| ID | Requirement | State | Source | Required evidence |
|---|---|---|---|---|
| V1-01 | First eligible review and accurate build status | IN_PROGRESS | src/main.ts, src/evolution-store.ts | Complete real review in isolated browser, count one persisted V1 |
| V1-02 | Personal decisions and both colors | IN_PROGRESS | src/past-you-bot.ts | Paired history comparison, two terminal games |
| V1-03 | Refresh, login and account isolation | IN_PROGRESS | src/use-player-evolution.ts, netlify/functions/evolution-state.mjs | New login, same seeded decisions, second account |
| V1-04 | Same-month accumulation | IN_PROGRESS | src/evolution-store.ts | Unchanged active snapshot, additional distinct archive rows |
| V1-05 | Storage and migration | IN_PROGRESS | supabase/evolution-learning-archive.sql, netlify/functions/lib/evolution-learning-archive.mjs | 45/100/500, duplicates, SQL round trip |
| V1-06 | Retry and concurrent writes | IN_PROGRESS | src/main.ts, netlify/functions/evolution-state.mjs | Interrupted save, simultaneous retries, previous active survives |
| P2 | Puzzle dependency | NOT_STARTED | PR 174 | Queue and regression after V1 gate |
| P3 | Chess Memory Core | NOT_STARTED | See PR 175 §9 | Historical import and recovery |
| P4 | Models, layers and drift | NOT_STARTED | See PR 175 §§10–13 | Blind evaluation and ablations |
| P5 | Arena, feedback and gate | NOT_STARTED | See PR 175 §§14–15 | Paired games and version pinning |
| P6 | Monthly jobs | NOT_STARTED | See PR 175 §13 | Week offline and recovery |
| P7 | Public bot, archive, dashboard and source links | NOT_STARTED | See PR 175 §§15–17 | Privacy, rollback, UI and references |
| P8 | Integrated acceptance | NOT_STARTED | See PR 175 §19 | Independent end-to-end regressions |

## Acceptance checkpoint, 2026-12-03

The seven user scenarios have evidence across the baseline and development runs. The earlier figure of 71% counted five of seven scenarios at that point. It measured neither overall engineering effort nor the full Adaptive Oren AI roadmap. Final candidate acceptance remains in progress.

| User scenario | Result observed | Evidence |
|---|---|---|
| 1. First DNA review creates V1 | Normal Chromium DNA flow with four recorded games, persisted by the real local services | evidence/browser-75d4815.json |
| 2. History changes play | Controlled four-game opening histories changed move selection at the same FEN | TEST_EVIDENCE.md |
| 3. Play both colors | Baseline completed both games by checkmate | evidence/browser-75d4815.json |
| 4. Reopen and sign back in | Authenticated reload, logout denial, login and replay using saved V1 | evidence/browser-75d4815.json |
| 5. Accumulate within the month | Second report grew archive from four to six while preserving the active snapshot | evidence/same-month.log |
| 6. Store 45/100/500 | PostgreSQL returned every real PGN exactly, overlapping inserts preserved row counts | evidence/archive-roundtrip-postgresql.log |
| 7. Failed write preserves existing bot | Latest report, eight rows, revision and previous active preserved; retry resumed | evidence/same-month.log |

The development browser run also injected an archive-write outage before first creation and recovered from the saved DNA report. The tests used isolated services. See evidence/implementation-retry.json. Review remains open for the latest code, compatibility with cached historical analyses, status feedback and CI.

On 2026-12-03 the explicit status correction and SQL input-type checks were committed at f16e28e. The independent browser, migration and focused regression evidence matched the exact patch digest. Hosted CI and remaining limitations must be checked before the merge decision. Historical DNA reports with neither archived source games nor a retained source PGN need reimport of the matching source games.
