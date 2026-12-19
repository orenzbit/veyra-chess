# Adaptive Oren AI decisions

## P3-06c-6 through 8, 2026-12-14

- For an unlinked saved or DNA copy use a SHA-256 of the complete normalized export under the existing owner key. Normalize only the byte-order mark, line endings and outer whitespace. Different rounds, comments, metadata or opponent names remain distinct without stronger identity evidence. Reuse matching older local IDs by scanning the owner and fingerprint index in pages of five, bounded by the saved-game capacity and a lookahead page. On exhaustion keep the source retryable. Do not remove previously stored games. The provider-link path remains independent.
- `memory-material-v1` derives a phase for each private ply from its immutable pre-move FEN. The total value of both sides' non-pawn, non-king material uses 3 for knights and bishops, 5 for rooks and 9 for queens. At most 16 means endgame, otherwise fullmoves up to 12 mean opening and the rest middlegame. This follows the existing Veyra convention. A promotion may change the classification. Invalid structure leaves the phase unknown. The projection does not duplicate data or add an engine evaluation.
- Choose chronological boundaries using game counts and timestamps alone. Keep overlapping starts and finishes together. Treat positions with equal piece placement, side and castling rights as familiar when they occur in any earlier partition. Ignoring en passant for this conservative exposure test can overcount familiar positions. Record the distinction explicitly. Keep the blind decisions out of all fitting and parameter selection.

## P3-05b, 2026-12-14

- Accept a complete HTTP 200 NDJSON export, including a legitimate empty body. A partial transfer, broken encoding, conflicting ID or missing game on a wider timestamp query leaves the checkpoint open. All tie probes share a time limit and byte budget. Keep partial data out of the page commit.
- Use a provider side only if the PGN names that are present agree with it. Keep contradictory exports private and ineligible. Request real clock readings and leave missing observations unknown. These changes stay in the memory adapter.
- Reuse the existing #193 branch for Phase 3 fixes. Its base is now #174. The earlier component PR numbers below describe the history of the branch.

## P3 provider context and source checks, 2026-12-12

- Store provider-only facts on the verified, private alias after matching the source. Do not overwrite the uploaded game. Conflicting colors veto training. A raw time control cannot establish a provider's official class.
- A PGN clock is the time remaining **after** a move. Keep it separate from engine evaluations, move quality and elapsed time. Preserve zero and fractions. Keep unaligned, conflicting or unavailable observations null. Do not infer a day from the import date.
- Fail closed when a malformed provider response would skip an archive or game. A well-formed empty archive is a valid result. A present but unplayable PGN is still a source record and stays ineligible. This check belongs to memory alone because the puzzle importer has a separate contract.
- Chess.com may put the rules, time control and ratings in JSON. Never interpret a standard-looking variant as proof of standard chess. Accept numeric rating fallback only with matching player headers. Unexpected side identity blocks training. Cap the provider response at 20 MiB total and give all HTTP requests for a page one shared 12-second timeout, consistent with the Lichess memory adapter. Exhaustion leaves an explicit incomplete or retryable result and retains the cursor.
- In the controlled exports, `UTCTime` equals `StartTime` for all 2,028 occurrences. Use `EndDate` and `EndTime` with an explicit UTC timezone to simulate the provider finish. Never derive a finish time from the import time. For an offline inventory only, count nominal clock bands using base seconds plus 40 increments, with cuts at 180, 600 and 3,600 seconds. This does not assign an official provider class. Count unrecognized controls separately. Keep the split, model training and promotion gates separate.

## Completed imports and conflict handling, 2026-12-13 (Israel)

- Retain idempotent completion for repeated import calls. For a deliberate refresh, use a server-computed precondition bound to the authenticated owner, linked provider and completed revision. Keep only the current scan marker with the checkpoint. A key is never authorization. Concurrent delivery must confirm the same marker without resetting an in-progress cursor.
- Re-read older months as well, since age alone cannot establish immutability. The existing one-page import limits and lease still apply. Keep lifetime counters and separate scan counters. A scan does not delete games absent from a later provider response. This API is explicit. It has no schedule or client trigger.
- Distinguish unverified local links from provider-confirmed identities. When the provider contradicts an existing confirmed mainline, suspend the affected source grant and stop that page without changing history. An exact replay can restore the matching grant. A historical double grant requires resolution, with both candidates ineligible. The restricted SQL functions resolve conflicts outside the requested page using the existing owner/source primary key. They perform no data cleanup.
- No new independent reviewer was assigned. The two-scan proof runs against a newly created, empty synthetic account on a loopback PostgREST instance. The runner requires an explicit disposable flag and checked owner for each database operation. It never fetches an external chess URL.

## P3-06 repair and provenance, 2026-12-12

- Publish validation fields only after checking every normalized row against a legal replay of the archived bytes. A service-role-only, security-invoker RPC matches the owner, game identity and expected JSON, then updates validation fields only. The composite key and count/range check exclude missing and extra rows. Concurrent edits fail closed. Identical successful retries converge without revisiting a completed account-wide cursor.
- Keep the source PGN, separate training grant, and bot-practice veto intact. A correction of the replay status cannot establish provider identity. The parser now requires the correct king and rook on every claimed castling flank and a zero halfmove clock for en passant.
- A saved-first game may lack provider facts. Keep provider-confirmed context with its private source alias after matching the complete move sequence. Do not infer a provider speed from raw PGN time control. Treat a different provider account or conflicting color as an explicit training risk.
- Acceptance reruns in this iteration are by the primary developer using prior review fixtures. No new agent or independent human approval is implied.

## P3-06 gates and evidence boundary, 2026-12-12

- Track P3-06 as `IN_PROGRESS` on candidate `ba1e9c475bd5b82730ad8f2c42b10eaf8a99903a`; supersede the earlier `NOT_STARTED` checkpoint without rewriting its history.
- The five fresh native DB retry proofs and 102-page PGN-corpus import support retry/data-integrity claims only. They do not substitute for the independent ply audit, exact-candidate authenticated API recheck, or live provider test.
- Keep records that cannot be legally verified explicitly ineligible. Resolve Rapid first and keep Rapid, Blitz, and Bullet cohorts separate before training or challenge claims.
- Before model consumption, require blinded held-out controls and a predefined, bounded weakness task with a baseline, sample size, uncertainty, and meaningful ceiling. Evaluate the 1.5× challenge target on that task; do not translate it to Elo. Measure preservation of supported strengths separately and require rollback evidence before promotion.
- Live Chess.com and official weights requests were blocked by proxy HTTP 403. Do not infer endpoint success, weights availability, or license compatibility. Resolve source/license review before adopting weights.
- Later stage gates remain model/layer ablations, arena/version pinning and failed-promotion recovery, monthly server-side job/offline recovery, public-bot/privacy/archive checks, and integrated acceptance. No engine, puzzle, production, or deployment change is implied by this documentation update.

## P3-06 bounded read repair, 2026-12-11

The memory projection fetches only the requested ply interval, while PostgREST offsets retrieve every matching engine observation in deterministic primary-key order. Keyed reads continue only through `nextPlyOffset`; `nextCursor` is null so an exact-game read cannot loop on an echoed identity. A pending legacy marker does not imply incomplete data: the reader verifies its narrow ordered ply-index set before declaring the game ready. A page alone cannot imply a complete training example. Training eligibility from the final owner-scoped alias read is authoritative, including a bot-practice alias that arrives after candidate scanning. Native review and full-bot acceptance remain open.

## Phase 3 Lichess intake, 2026-12-07

The current isolated implementation and verification state are recorded in the [Phase 3 plan](../chess-memory-phase3-plan.md#p3-05--lichess-history-import) and [evidence](../chess-memory-phase3-evidence.md#lichess-history-import-candidate-226a7b3). Lichess memory pagination uses a separate NDJSON adapter and provider-scoped cursor; the existing puzzle fetcher is intentionally untouched. Import-only proof does not authorize model consumption. The remaining P3-06 contract includes durable pre-move FEN/UCI for all eligible legal sources, owner-scoped shared reads, bot-practice exclusion, and a blinded full-bot test gate.

Use the existing PR 173 archive and revision-checked state API as the baseline. Inspect append, retrieval and confirmed reload before changing schema. Keep DNA analysis and PR 174 puzzle-specific code out of this patch.

Treat recorded PGNs, synthetic annotations, in-memory API fixtures, isolated SQL tests and authenticated end-to-end games as distinct evidence. A bounded game can satisfy legal move checks but a completed game requires a terminal board or a genuine game-ending event.

Private Monthly and the public monthly profile workflow require separate analysis. The latter runs on the third day of the month and opens a profile PR. This workflow does not establish server-driven first-of-month personal model promotion.

The private hourly Netlify function calls runHostedMonth, which claims a lease, restores a SQLite checkpoint, runs collect/tickWithSiteProgress and publishes through the private-month RPCs. That path requires separate verification against the active personal V1 state before attributing Adaptive Bot automation to it.

## Single adaptive opponent

The playing bot combines personal style and targeted challenge in the same game. Preserve the player's measured level and preferences in strengths. For a supported weakness, target 1.5 times the player's performance on a defined, bounded task and create opportunities for the player to practice it when natural legal play permits. Evaluate style fidelity and challenge separately on held-out games and positions, account for uncertainty and metric ceilings, and measure the player's subsequent improvement separately. This is a future model acceptance rule; Phase 1 still requires verified creation, persistence and play.

## Isolated setup and recovery

Use a disposable database with the project's existing schema, Supabase Auth and PostgREST. Apply supabase/migrations/20261201183006_evolution_state_and_public_oren_bot.sql followed by supabase/migrations/20261202193000_evolution_learning_archive.sql for these features. The repository migration check creates its own PostgreSQL container. Confirm that the archive table permits the service role to select and insert and denies anonymous and authenticated table access before testing the authenticated API.

For a separate Netlify test context, point SUPABASE_URL, SUPABASE_ANON_KEY and the Functions-only SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) at that isolated project. Set SITE_URL to the test origin and supply an isolated AUTH_SESSION_SECRET for session signing. Use the checked-in netlify.toml build and /api routing. Confirm the target database identity before any test writes. Local evidence used a loopback dispatcher and the actual function handlers, not a hosted Netlify deployment.

If a release candidate fails, retain the current deployed version and existing database contents. To roll back a future authorized rollout, switch application code to the prior compatible version while retaining the archive and its reference reader. A version predating the archive reader needs a tested compatibility restoration for reference-only snapshots before traffic is switched. Roll back failed schema application through its transaction; do not drop archived user games.

## Phase 3 — Chess Memory Core design checkpoint

Treat the existing `user_games` table as a bounded upload/sync feature, not the long-term memory store: it is capped at 500 rows and does not record provider game IDs. Reuse the Chess.com archive parser and metadata rules in `src/game-archive.ts`, the per-account private storage patterns in `netlify/functions/chess-dna.mjs` and `netlify/functions/evolution-state.mjs`, and the month-fetch/recovery lessons in `scripts/private-monthly/collect.mjs`; do not copy its hard-coded Oren account or its SQLite training store into user memory.

The memory archive should have an immutable per-owner game record with the original PGN and available source metadata, plus a separate per-owner import checkpoint. Use a cryptographic fingerprint over a canonicalized, legally replayed game where possible, while retaining provider ID and URL as provenance. Keep source aliases so one game discovered in DNA, the saved-game area and Chess.com can resolve to one memory record. If two records cannot be proven to describe the same game, preserve both instead of merging by player names/date alone. Do not synthesize missing time, evaluation, result, color or source identifiers.

Import bounded work, checkpoint only after all records for that unit are durably stored, and make replay idempotent so a lost response or partial month can safely retry. Derive ownership from the authenticated session. Use Chess.com’s public archive API and avoid scraping. Preserve existing DNA and puzzle routes as independent consumers; do not let memory import trigger DNA reanalysis or puzzle generation by itself. Lichess remains deferred until Chess.com import and stored Veyra-history backfill are verified.

## Phase 3 status decision, 2026-12-06

The work breakdown, fixed task IDs, original acceptance scope, limits, and evidence status are maintained in [Chess Memory Phase 3 plan](../chess-memory-phase3-plan.md). The saved-game outbox design and its local/native evidence are in [Chess Memory Phase 3 evidence](../chess-memory-phase3-evidence.md), candidate `b755468` / stacked draft PR #189. This follow-up keeps Lichess in a separate bounded slice; do not change the existing puzzle Lichess fetcher.

## DS4 development scope

Keep the arena in a separate development branch with no activation route. Validate the shipped rules bundle by SHA-256. Replay history when resuming, then update the same board during each slice. Retain the original independent replay checks for submitted records. Do not award a draw on a computation cap. Use the existing MIT rules bundle. No runtime dependency was added.
