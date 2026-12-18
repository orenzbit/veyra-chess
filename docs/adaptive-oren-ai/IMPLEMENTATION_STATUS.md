# Adaptive Oren AI implementation status

## Private memory verification, 2026-12-14

Current work on draft [#193](https://github.com/orenzbit/veyra-chess/pull/193), targeting main. Includes the #173 and #174 history, #176–#180, #189, #191 and the isolated Arena implementation. Consolidation does not imply release approval. P3-02 through P3-05 remain locally verified. Four of six original items satisfy their local acceptance gates. P3-01 and P3-06 remain open.

| ID | State | Evidence or remaining test |
|---|---|---|
| P3-01c | VERIFIED | Frozen code `3abd39c` handles explicitly requested owner-scoped restarts. Five local database checks and five local authenticated checks passed for both providers. The second 102-page scan added zero games. See P3-06c-5. |
| P3-01d | IMPLEMENTED | A confirmed ID pointing to different moves produced two training grants. The importer now refuses the change. New SQL checks protect legacy reads across pages. Verify the whole corpus and the full release suite. |
| P3-01-live | BLOCKED | The published test environment network policy permits package hosts only. Neither chess provider is in the effective allowlist. Local exports end in October 2026. |
| P3-06b | VERIFIED | All 15 local retry, projection and authenticated API checks passed on `3abd39c`. No production accounts or live provider responses. |
| P3-06c-5 | VERIFIED | Reconciled available exports twice on an empty account with `scripts/check-chess-memory-native-rescan.mjs`. The initial test adapter disallowed the validation RPC. The revised adapter checks the exact owner and method, including on that RPC. Both scans of 2,028 occurrences on `bd32cc1` preserved the same 1,959 rows. |
| P3-05b | VERIFIED | Lichess partial responses, changed tied pages and contradictory sides, controlled fixtures only. Five focused and five native runs passed on the code committed as `8e86875`. |
| P3-06c-6 | VERIFIED | Local and DNA copies of an unlinked PGN produced two rows. On `8b595e3` five native and five focused runs verified both arrival orders, concurrency, seven aliases across three rounds, legacy reuse, retry and practice exclusion. |
| P3-06c-7 | VERIFIED | On `1a84571`, five focused and five native boundary runs passed. Both read projections matched the reference on all 103,361 eligible pre-move positions. Read-only SQL agreed for all moves and for the owner subset. |
| P3-06c-8 | VERIFIED | Local source replay, SQL and private reads agree on 720 groups and 1,344 / 268 / 308 games. Preserve whole games and unknown official time classes. Check the source replay separately from PostgREST. No model fitting. |
| P3-06 | IN_PROGRESS | Complete the source and final review gates. No independent approval of the latest revision. Model training remains downstream. |

## Controlled source reconciliation, 2026-12-13 (Israel)

Main worktree for [draft #193](https://github.com/orenzbit/veyra-chess/pull/193) follows [#191](https://github.com/orenzbit/veyra-chess/pull/191). The six original items remain four verified locally (P3-02 to P3-05), with P3-01 and P3-06 open. Subtasks below do not change that denominator. No independent approval of this revision, live history reconciliation, model training, production migration, merge or deployment.

| ID | State | Test or remaining requirement |
|---|---|---|
| P3-01b | VERIFIED | On `1df7135`, malformed responses no longer commit a false empty history. Five native retry databases and five runs of the ten memory checks passed. Verified rules and side exclusions. |
| P3-01c | TEST_FAILED | Reproduction on `1df7135` with a completed empty account then one new game. Repeated import performed zero reads and still returned complete. Implement explicit authenticated re-scan without resetting an active lease or losing games. |
| P3-01-live | BLOCKED | Published cloud policy permits package registries only. Public archive coverage is unverified after the latest repository files (October 2026). |
| P3-06b | VERIFIED | `1df7135` passed 15 fresh local runs and a separate provider fault suite. See [evidence](TEST_EVIDENCE.md#controlled-source-reconciliation). |
| P3-06c-4 | VERIFIED | Read-only inventory and independent PGN replay agree on all six rows, including totals. 1,920 games have owner decisions. Prior simulated timestamps used starts. Corrected end fields agree for every stored game. |
| P3-06 | IN_PROGRESS | Verify the final candidate after refresh, record complete evidence, and keep unresolved official time classes and independent review visible. No new subagents authorized. |

## P3 provider context and source checks, 2026-12-12

Four of six original Phase 3 items have local verification. This count excludes both P3-01 and P3-06. See the [acceptance plan](../chess-memory-phase3-plan.md).

| ID | State | Scope and evidence |
|---|---|---|
| P3-01b | TEST_FAILED | Four malformed Chess.com responses completed with zero games and no subsequent fetch. Add a memory-only contract check and test checkpoint recovery. |
| P3-01-live | BLOCKED | The local environment has no approved provider access. No live history completeness claim. |
| P3-06c-1 | VERIFIED | Provider context arrived in both source orders on `e16cd56`. The private alias resolves confirmed color, class, ratings and dates. See [tests](TEST_EVIDENCE.md#p3-provider-context-and-source-checks-2026-12-12). |
| P3-06c-2 | IN_PROGRESS | Independent legal replay and read-only SQL reconciliation of a new isolated import on frozen `079a8bb`. |
| P3-06c-3 | VERIFIED | Focused clock fixtures and the loopback history/training read of 103,361 plies from real exports passed on `079a8bb`. No clock mismatches and 3,129 unknown clocks. |
| P3-06 | IN_PROGRESS | End-to-end review, full source evidence and whole-game cohort inventory remain open. No model fitting or promotion. |

## P3-06 reimport repair, 2026-12-12

[Draft PR 193](https://github.com/orenzbit/veyra-chess/pull/193) follows [PR 191](https://github.com/orenzbit/veyra-chess/pull/191). Four of the six original Phase 3 items have local verification, P3-02 through P3-05. P3-01 has controlled import evidence only. P3-06 is still IN_PROGRESS. These are equally counted work items, not a measure of model accuracy or total development.

| ID | State | Work and evidence |
|---|---|---|
| P3-06a | IN_PROGRESS | Earlier independent fixtures found false acceptance of impossible castling rights and inconsistent en passant clocks, plus a valid reimport hidden by stale metadata. The fixes passed local reruns on `fdcd4fc`. No new independent agent review was requested for this iteration. |
| P3-06b | VERIFIED | Local application/API checks on `fdcd4fc` used a fresh native database for each of 15 runs. Synthetic authentication, source fixtures and a loopback gateway only. See [test evidence](TEST_EVIDENCE.md#p3-06-reimport-repair-2026-12-12). |
| P3-06c | TEST_FAILED | A saved-first record could gain a provider training grant while the owner color, speed and game finish time remained unknown. Reproduce both arrival orders, preserve the original record and verified context, and retest across accounts and bot exclusions. A stable corpus replay and a whole-game cohort inventory are pending. |
| P3-01-live | BLOCKED | Outbound requests returned HTTP 403. The user chose local testing. Real-time provider response behavior and completeness of current history remain unverified. |
| P4 | NOT_STARTED | No identity vector fitted. A research spike and source/license review do not constitute model validation. |

## Earlier checkpoint, 2026-12-12 — P3-06 candidate `ba1e9c4`

The current branch is `codex/p306-read-repair` at `ba1e9c475bd5b82730ad8f2c42b10eaf8a99903a`. PR #193 is stacked on PR #191. Code Guardian run [48886272750](https://github.com/orenzbit/veyra-chess/actions/runs/48886272750) passed. The candidate passed `npm run build`, `npm run check`, `npm run check:chess-memory`, `npm run check:sync-isolation`, and `npm run check:account-sync` (5 commands; see [evidence](TEST_EVIDENCE.md#p3-06-candidate-ba1e9c4)).

Five fresh PostgreSQL 17.9/PostgREST retry proofs passed with zero product assertion failures. A controlled 102-page import of the local PGN corpus completed: 2,028 games seen, 1,959 unique games added, 69 duplicates, 1,928 legal and 31 explicitly unverified. No username, PGN, move, or private record is reproduced here. These results verify controlled-data retry/import behavior, not the provider's live endpoint.

**P3-06 remains IN_PROGRESS.** An independent ply-projection audit and an authenticated API recheck on this exact candidate remain pending. Live Chess.com and official weights access returned proxy 403; actual provider behavior and the weights licensing review are open. This is local/native evidence, not production acceptance. Next gates are ordered in the [Phase 3 plan](../chess-memory-phase3-plan.md#p3-06--integrated-phase-3-acceptance): finish independent/API review; establish Rapid-first eligible data; run blinded controls; measure the 1.5× challenge target on a defined bounded task while checking strength preservation; then proceed to model/layer, arena/promotion, monthly automation, public-bot, and integrated acceptance stages.

## Status update, 2026-12-07

P3-05 Lichess intake is verified for controlled synthetic/native coverage on isolated branch `codex/chess-memory-lichess`, code SHA `226a7b3a02fb269662fd12dd397b34c16941802a`, stacked on PR #189 head `8757c26506b4609173164b4e705825e55f8c8083`. It is published as draft [PR #191](https://github.com/orenzbit/veyra-chess/pull/191). Focused local suites pass; root independently passed `npm run prebuild && npm run check` on core parent `19f3273`. Five fresh native PostgREST/PostgreSQL runs and an integrated retry probe passed on that parent; independent Luna review ran the API and pager suites on exact `226a7b3` and accepted its response-only delta. GitHub Code Guardian run [48015705801](https://github.com/orenzbit/veyra-chess/actions/runs/48015705801) passed; no Verify project run is listed. Public Lichess access remains unverified because outbound proxy access is blocked. P3-06 was NOT_STARTED at this historical checkpoint; it is now IN_PROGRESS on `ba1e9c4` as described above. See the [P3-05 plan](../chess-memory-phase3-plan.md#p3-05--lichess-history-import) and [evidence](../chess-memory-phase3-evidence.md#lichess-history-import-candidate-226a7b3).

At that checkpoint, P3-06 was IN_PROGRESS for bounded read-projection repairs on isolated branch `codex/p306-read-repair`, based on `ac2dc12974ecf4d2c999b9537fcdf05911a99117`. Its local regression covered all engine observations over PostgREST's 1,000-row cap, bounded requested-ply queries with deterministic decision ordering, late bot-practice exclusions, and incomplete projections. The newer candidate's native retry evidence is recorded above; independent ply audit, authenticated API recheck, and blinded full-bot gate remain pending. See the P3-06 plan and TEST_EVIDENCE.

## Status update, 2026-12-06

Phase 3 has four stacked draft PRs: [#177](https://github.com/orenzbit/veyra-chess/pull/177) imports bounded Chess.com archive pages, [#179](https://github.com/orenzbit/veyra-chess/pull/179) backfills saved games and DNA decisions, [#180](https://github.com/orenzbit/veyra-chess/pull/180) binds Chess.com requests to the saved account setting, and [#189](https://github.com/orenzbit/veyra-chess/pull/189) projects normal saved-game writes through a durable outbox. PR #189's frozen code SHA is `b755468e8023d0dc3ac28384e9ddbdc8d0e42bbc`, on `codex/chess-memory-incremental`, based on #180. Focused local checks and five independent fresh PostgREST/PostgreSQL checks pass on that exact SHA. These are isolated development checks, not production deployment or hosted CI evidence. See [Chess Memory Phase 3 evidence](../chess-memory-phase3-evidence.md) and the [Phase 3 plan](../chess-memory-phase3-plan.md).

Remaining Phase 3 acceptance includes incremental/recent public-provider collection, Lichess ingestion, proof of ownership for user-declared provider names if required for personal training, and broader end-to-end review. Current user storage is bound to the authenticated owner; the username saved in settings is user-declared and not provider-verified. No private provider API is used.

The seven Phase 1 user scenarios passed in isolated local browser/service runs: first DNA report and V1 persistence, history-dependent move choice, both colors, reload and account reauthentication, same-month accumulation, database archive round trip, and failed-write recovery. Evidence references are listed in the historical checkpoint below. This is local acceptance evidence, not a hosted or production run.

Phase 2 commit `0044d1b443b8244cfff4723883999fcab86f9c6f` has successful GitHub checks: [Verify project run 47206256189](https://github.com/orenzbit/veyra-chess/actions/runs/47206256189) and [Code Guardian & Safety Gate run 47206256424](https://github.com/orenzbit/veyra-chess/actions/runs/47206256424). PR 174 remains a draft; its instructions still require review and explicitly authorized setup before any deployment or database application.

The table below is the **2026-12-02 historical snapshot** of roadmap state. Its original Phase 1 and Phase 2 states are retained as then-current context; use the dated status updates above for current evidence.

| ID | Requirement | State | Source | Required evidence |
|---|---|---|---|---|
| V1-01 | First eligible review and accurate build status | IN_PROGRESS | src/main.ts, src/evolution-store.ts | Complete real review in isolated browser, count one persisted V1 |
| V1-02 | Personal decisions and both colors | IN_PROGRESS | src/past-you-bot.ts | Paired history comparison, two terminal games |
| V1-03 | Refresh, login and account isolation | IN_PROGRESS | src/use-player-evolution.ts, netlify/functions/evolution-state.mjs | New login, same seeded decisions, second account |
| V1-04 | Same-month accumulation | IN_PROGRESS | src/evolution-store.ts | Unchanged active snapshot, additional distinct archive rows |
| V1-05 | Storage and migration | IN_PROGRESS | supabase/evolution-learning-archive.sql, netlify/functions/lib/evolution-learning-archive.mjs | 45/100/500, duplicates, SQL round trip |
| V1-06 | Retry and concurrent writes | IN_PROGRESS | src/main.ts, netlify/functions/evolution-state.mjs | Interrupted save, simultaneous retries, previous active survives |
| P2 | Puzzle dependency | IN_PROGRESS | [PR 174](https://github.com/orenzbit/veyra-chess/pull/174) at 0044d1b | Independent PostgreSQL/engine gate passed; CI succeeded in runs 47206256189 and 47206256424; PR remains draft |
| P3 | Chess Memory Core | IN_PROGRESS | PRs 177, 179, 180, 189; see the [Phase 3 plan](../chess-memory-phase3-plan.md) | Archive import, saved/DNA backfill, account binding, and saved-game outbox are locally/native verified; Lichess and integrated acceptance remain |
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

## Phase 3 source audit, 2026-12-03

Phase 3 work is isolated in `/workspace/veyra-chess-phase3` on `codex/phase3-chess-memory`, based on the tested Phase 2 commit `0044d1b443b8244cfff4723883999fcab86f9c6f`. No Phase 3 source or database changes have been made yet.

- `src/game-archive.ts` already fetches public Chess.com month archives newest-first, extracts PGN metadata and currently caps a request at 1,000 games. Its browser path does not persist the full history.
- `netlify/functions/sync.mjs` stores manually uploaded PGNs in `user_games`, with a 500-row cap and limited metadata. Its `pgn_hash` deduplicates normalized whitespace per account but does not retain Chess.com source IDs or support an unbounded history.
- `src/course-game-identity.ts` recognizes Chess.com and Lichess IDs and supplies an existing course-level stable ID; its fallback move identity is a 32-bit hash and should not become the archive's only uniqueness key.
- `scripts/private-monthly/collect.mjs` demonstrates Chess.com month archive fetching and uses `stableCourseGameId`, but it is hard-coded to the `orenzbit` account and stores training records in its private SQLite data. It is not a user archive importer.
- `user_chess_dna_games` and `user_chess_dna_reports` already contain private DNA analyses, report fingerprints and source PGN for recent analyzed games. Historical reports without a stored PGN need a provider re-import when matching source history remains available.

Proposed acceptance for the Chess.com slice: an authenticated user can start and resume a bounded import from their saved Chess.com username; each completed archive month is checkpointed only after its game writes succeed; replaying a month after a partial failure creates no duplicate memory entries; source game ID, URL, PGN, date, time class, player color, result and ratings are recorded only when present; existing DNA and uploaded games can be added to the same per-user memory index; rows stay isolated by owner and survive bot-version changes. Tests must cover several real PGNs served by a controlled Chess.com API fixture, more than one month, load-size bounds, invalid/missing metadata, duplicate import, partial write recovery, username changes, cross-account isolation, provider/source overlap, and preservation of source PGNs. Lichess support remains a later slice in the source order.

This is a design checkpoint, not implementation evidence. Do not mark Phase 3 verified until the import and recovery path passes independent local database and API tests.

## DS4 isolated integration

- DS4-01 IMPLEMENTED. Adapted the user-supplied arena and bound selectors to Veyra rules in arena/veyra.mjs. Run npm run check:arena. Verify legal replay, abort handling, identity pins and staged match accounting.
- DS4-02 BLOCKED for activation. Require real model artifacts, isolated owner-scoped durable storage, server worker recovery, production-independent match quality evidence and independent review before enabling the feature. Phase 3 gates remain unchanged.
