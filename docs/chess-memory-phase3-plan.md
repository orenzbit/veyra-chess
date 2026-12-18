# Chess Memory Phase 3 plan and status

Last reviewed 2026-12-14. Development branch `codex/p306-read-repair` in draft [#193](https://github.com/orenzbit/veyra-chess/pull/193) now contains #177, #179, #180, #189 and #191 and targets #174. References to those closed components below describe their original checks. The six main gates are unchanged.

## Original acceptance and scope

Phase 3's original acceptance is an authenticated, resumable private game-memory path: bounded provider archive imports; durable source PGNs and only metadata actually present; owner isolation; retry without duplicate memory; saved uploads and DNA analyses joining the same per-user index; and legal, source-aligned decisions only. A source that cannot be verified or replayed stays ineligible. Existing engine, puzzle selection, course behavior, and production data are outside this phase's current changes.

PR #189 adds incremental projection after the existing normal `/api/sync` saved-game write. It uses a transaction-backed per-owner 500-game limit and durable outbox, then a bounded scheduled worker. The current P3-05 branch adds Lichess history intake separately; neither increment implements memory-driven engine/training consumption or hosted setup. Public provider account names are user-declared saved settings; the code does not prove ownership of those public profiles.

## Fixed work items

### P3-01 — Bounded Chess.com history import

- **State:** IMPLEMENTED; recorded-source behavior verified locally. Live provider coverage remains blocked by the outbound proxy.
- **P3-01b, VERIFIED locally.** The four malformed-response failures on `079a8bb` are covered by a memory-only adapter, focused checks and five fresh native retry runs on `1df7135`. Live account reconciliation remains separate.
- **P3-01c, VERIFIED locally on `3abd39c` and `bd32cc1`.** A completed import cannot discover new data. Depend on P3-01b. Add a conditional re-scan to the authenticated memory API and provider checkpoint helpers only. Keep the prior import's idempotent completion, counters and private archive. Never restart partial work. Test stale or foreign tokens, two clients, lost acknowledgements, completed empty and nonempty scans, repeat scan, owner changes, both providers and fresh PostgreSQL. No shared puzzle changes, model changes or automatic scheduling.
- **Work / reason:** Import private Chess.com archive pages with stable tied-timestamp pagination, checkpoints, retry, and owner isolation.
- **Files:** `netlify/functions/lib/chess-memory-import.mjs`, `netlify/functions/chess-memory.mjs`, `supabase/migrations/20261204100000_chess_memory_core.sql`, `docs/chess-memory-phase3-evidence.md`.
- **Depends on:** PR #174 (`0044d1b`); stacked draft PR #177.
- **Do not change:** Existing puzzle/course paths, public-provider services, or production DB.
- **Risk:** Live Chess.com API response behavior is not covered from this network-restricted environment.
- **Acceptance / evidence:** Five-record tied-time pager fixture; recorded month with 310/310 source rows, 16 checkpoints, 308 legal replay and 2 unverified; retries, duplicate export, owner isolation and API errors documented in evidence.

### P3-02 — Saved-game and DNA history backfill

- **State:** VERIFIED on local PostgREST/PostgreSQL and focused tests.
- **Work / reason:** Backfill saved `user_games` and source-preserving current-version DNA analyses; store move decisions only after legal replay and exact UCI alignment.
- **Files:** `netlify/functions/lib/chess-memory-local.mjs`, `netlify/functions/lib/chess-memory-pgn.mjs`, `supabase/migrations/20261205100000_chess_memory_local_sources.sql`.
- **Depends on:** PR #177; stacked draft PR #179.
- **Do not change:** DNA engine implementation, puzzle behavior, or course behavior.
- **Risk:** Historical DNA rows without retained source PGN remain unavailable; saved rows do not become provider-verified merely because their PGN contains a URL.
- **Acceptance / evidence:** Source-order aliasing, owner isolation, bot exclusion, legal replay, malformed input retry, and provider collision probes; see the exact-candidate evidence in PR #179 and the evidence document.

### P3-03 — Bind Chess.com requests to saved account setting

- **State:** VERIFIED on local GoTrue/PostgREST API probe.
- **Work / reason:** Stop request-supplied usernames selecting public history for a different account; derive the provider name from the authenticated owner's saved settings and reject mismatches before provider work.
- **Files:** `netlify/functions/chess-memory.mjs`, `scripts/check-chess-memory-api.mjs`.
- **Depends on:** PR #179; stacked draft PR #180.
- **Do not change:** Private provider APIs or the existing settings-save flow.
- **Risk:** The saved username is user-declared and is not proof of control over the public provider profile.
- **Acceptance / evidence:** Missing profile, invalid/mismatched input, profile change, owner isolation, logout/relogin, and no provider call on rejection.

### P3-04 — Incremental saved-game outbox projection

- **State:** VERIFIED on frozen code SHA `b755468e8023d0dc3ac28384e9ddbdc8d0e42bbc` in local checks and five independent native database runs; stacked draft [PR #189](https://github.com/orenzbit/veyra-chess/pull/189) is now part of #193.
- **Work / reason:** Ensure every normal saved-game write can update memory without relying on the completed historical cursor or a later client request.
- **Files:** `netlify/functions/sync.mjs`, `netlify/functions/lib/chess-memory-local.mjs`, `netlify/functions/lib/chess-memory-saved-outbox.mjs`, `netlify/functions/chess-memory-saved-outbox-hourly.mjs`, `supabase/migrations/20261206100000_chess_memory_saved_outbox.sql`, `scripts/check-chess-memory-outbox.mjs`.
- **Depends on:** PR #180; frozen code candidate `b755468e8023d0dc3ac28384e9ddbdc8d0e42bbc`; stacked draft PR #189.
- **Do not change:** Saved-game capacity (500), browser roles' table access, historical checkpoint semantics, or production database.
- **Risk:** The migration must be applied before deployment. The worker processes at most five rows per ten-minute run, so sustained load beyond that rate can build backlog. Only saved-row writes through the RPC receive the per-owner atomic cap.
- **Acceptance / evidence:** Same-PGN resend at cap; concurrent distinct and identical submissions at the cap; source/outbox transaction rollback; worker retry without client traffic; lease expiry/backoff; delete/readd and legacy-row queue repair; bot remains excluded; unknown time metadata remains null. Local and five independent fresh native DB checks passed. See the evidence document; no corpus data is part of this slice.

### P3-05 — Lichess history import

- **State:** VERIFIED for controlled synthetic/native coverage on code candidate `226a7b3a02fb269662fd12dd397b34c16941802a`. Five fresh native runs and an integrated retry probe passed on core parent `19f3273de9ed8fad8f6c9018a33f7db22f8598c9`; the final route-only timeout DTO delta passed both focused suites under independent Luna review. Stacked draft [PR #191](https://github.com/orenzbit/veyra-chess/pull/191) is now part of #193. Code Guardian run `48015705801` passed, and no Verify project run is listed yet. Live provider behavior remains unverified.
- **Work / reason:** Add public Lichess history to the private memory through a provider-specific bounded NDJSON pager, durable owner/provider checkpoint, and exact source aliases.
- **Files:** `netlify/functions/lib/chess-memory-lichess.mjs`, `netlify/functions/chess-memory.mjs`, `netlify/functions/lib/chess-memory-import.mjs`, `netlify/functions/lib/chess-memory-local.mjs`, `supabase/migrations/20261207100000_chess_memory_lichess_import.sql`, and `scripts/check-chess-memory-lichess.mjs`.
- **Depends on:** P3-04, PR #189 code base, and the reviewed tuple-cursor contract.
- **Do not change:** Existing `fetchLichessPage` puzzle behavior, engine behavior, puzzle selection, production data, or provider-private APIs.
- **Risk:** Lichess time filters do not document boundary inclusivity, and games can share a millisecond timestamp. A cohort that reaches the 1,000-record provider cap is returned as explicit incomplete with unchanged cursor. The user-saved profile name is not proof of profile ownership. Live endpoint access from this environment remains blocked.
- **Acceptance / evidence:** Local tests cover inclusive/exclusive `until`, mixed-case IDs and same-millisecond ties, a 3-game tie at the default 100-row boundary, a saturated trailing cohort, a shared 12-second adaptive-fetch deadline, retryable timeout DTO, and source metadata. Five native runs on parent `19f3273` checked owner/provider separation, no network or writes on username mismatch, PGN/clock roundtrip, bot exclusion, saved-first 12-character URL normalization, divergent-link isolation, interrupted-checkpoint retry/counters, 103 source records, outages, and overflow. Independent Luna review ran API and pager component suites on exact `226a7b3`. Live provider coverage remains separate and unverified. See the evidence document.

- **P3-05b, VERIFIED locally.** In `chess-memory-lichess.mjs`, reject partial or inconsistent pages, preserve the last cursor and keep contradictory player assignments out of training. Depends on P3-05. Keep puzzle fetching independent. Five focused and five real loopback database runs with controlled replies passed. See [evidence](adaptive-oren-ai/TEST_EVIDENCE.md#private-repeat-imports-and-failure-recovery-2026-12-14).

### P3-06 — Integrated Phase 3 acceptance

- **State:** IN_PROGRESS. Provider context and clock changes passed local focused tests. Corpus, provider integrity and final review are tracked separately.
- **Work / reason:** Confirm import, backfill, retries, metadata, and account isolation compose through the intended authenticated flow.
- **Files:** Phase 3 API, source adapters, migrations, and documented tests.
- **Depends on:** P3-01 through P3-05.
- **Do not change:** Engine behavior, puzzle selection, production setup, or deployment without the required approval.
- **Risk:** Live Chess.com and official weights requests returned proxy HTTP 403. Provider behavior and the availability of verified checkpoint bytes remain unresolved. A separate upstream license clarification is recorded in PR #178. Unavailable or illegal source PGNs must remain visibly unverified and excluded from training.
- **Repair evidence:** [Candidate fdcd4fc](adaptive-oren-ai/TEST_EVIDENCE.md#p3-06-reimport-repair-2026-12-12) passed [Code Guardian](https://github.com/orenzbit/veyra-chess/actions/runs/49006402711), 15 fresh local database runs and the focused JS checks. The hosted project verification job was not listed.
- **Earlier evidence:** Candidate `ba1e9c4` passed five named CI/local commands and Code Guardian run `48886272750`; five corrected fresh PostgreSQL 17.9/PostgREST retry proofs passed (zero product assertion failures); a controlled 102-page corpus import reconciled 2,028 seen = 1,959 added + 69 duplicates, with 1,928 legal and 31 unverified. See [candidate evidence](adaptive-oren-ai/TEST_EVIDENCE.md#p3-06-candidate-ba1e9c4). These are not independent ply/API review or live provider evidence.
- **Execution gates, in order:**
  1. **P3-06a — Independent projection audit.** Audit code and native fixtures on exact `ba1e9c4`, including paging beyond PostgREST's row cap, deterministic ordering, incomplete/missing rows, and late bot-practice exclusion. Exit only on recorded independent findings and resolved defects.
  2. **P3-06b — Authenticated API recheck.** Exercise exact candidate against isolated Auth/PostgREST, account switching, mismatch rejection before provider work, retry, and source reconciliation. Record counts and sanitized evidence; no production writes.
  3. **P3-06c — Eligible data freeze.** Select legally verified user games; prioritize Rapid, report Rapid/Blitz/Bullet separately, exclude bot-practice and unverified records, and document split by whole games before fitting or evaluation.
     - **P3-06c-1, VERIFIED locally.** The original saved-first failure was repaired in `e16cd56`. Test both arrival orders for Chess.com and Lichess, bot and conflicting-color vetoes, private grants and alias retry in `scripts/check-chess-memory-context.{mjs,sql}`. Confirmed by fresh loopback API and restart checks. Source games remain unchanged.
     - **P3-06c-2, VERIFIED locally on `3abd39c`.** Reconcile the checked-in PGN cohort with a frozen code checkout and a fresh database. Recount provider identities, legal and unverified records, positions, owner decisions and raw control buckets by independent replay and read-only SQL. Missing official provider classes stay unknown. No weights, training or evaluation in this task.
     - **P3-06c-3, VERIFIED locally.** Owner reads aligned with centisecond and partial/ambiguous PGN clock fixtures and all mainline clocks in the controlled exports on `079a8bb`. See `scripts/check-chess-memory-clocks.mjs` and `scripts/check-chess-memory-native-corpus.mjs`. The DNA parser and puzzles are unchanged.
     - **P3-06c-4, VERIFIED locally.** The read-only SQL inventory and independent PGN replay agree on whole games and raw duration groups. The old fixture used the start clock in the simulated finish field. With explicit UTC EndDate/EndTime there are no timestamp mismatches. Keep official provider classification, model splits and training separate. See [evidence](adaptive-oren-ai/TEST_EVIDENCE.md#controlled-source-reconciliation).
     - **P3-06c-5, VERIFIED locally.** Run the same exports through two complete imports and compare immutable rows on a fresh owner. Test adapter limited to loopback. Results in the repeat-import evidence.
     - **P3-06c-6, VERIFIED locally on `8b595e3`.** Depends on P3-02 and P3-04. Probe copies without a source link in `chess-memory-local.mjs`. Keep PGN provenance, rematches and owner boundaries intact. Require sequential and concurrent saved and DNA fixtures, retries, practice exclusion, engine-decision alignment and native SQL counts. No DNA algorithm changes or user row removal.
     - **P3-06c-7, VERIFIED locally on `1a84571`.** Depends on legal ply projection. Derive a versioned phase from the archived FEN before the move in `chess-memory-plies.mjs`. Test custom starting positions, material and move boundaries, malformed data, both private projections and replay of the tracked games. Do not claim the phase is a measured evaluation or change the puzzle engine.
     - **P3-06c-8, VERIFIED on local exports.** Depends on P3-06c-2, 4, 6 and 7. Audit a provisional 70/15/15 chronological split on the available games with verified owner decisions. Use aggregate-only scripts under `scripts/` and `scripts/lib/`. Exclude unverified, practice, missing-time and empty-owner games. Never separate intersecting time intervals or split a game. Detect duplicated identities and report familiar versus unseen positions, including known opening positions. Verify against synthetic ties, duplicates, shuffled order, an independent SQL count and an actual private projection. Do not publish game-level assignments, infer speed from a clock or tune a model.
  4. **P4 — Blinded controls and model quality.** Freeze model/version and held-out whole-game/position controls before tuning. Define one supported weakness task, baseline, sample size, uncertainty, and ceiling; measure the 1.5× target on this bounded metric and measure preserved strengths separately. Do not express this as an Elo multiplier. Resolve official weights availability and license compatibility before incorporating them.
  5. **P5 — Layers and arena/promotion.** Add only evidenced layers; run ablations, pinned-version games for both colors to terminal outcomes, strength/style gates, and failed-promotion rollback.
  6. **P6 — Monthly automation.** Prove server-side execution without user login, idempotent recovery, missed-cycle handling, and a week-offline simulation; preserve active model on failed candidate.
  7. **P7/P8 — Public bot and integrated acceptance.** Verify privacy, archive/source links, account isolation, UI states, and regression across DNA/puzzles/courses; only then assess full acceptance. No deployment or production migration is authorized by these gates.

## Decisions and verification limits

- The normal saved-game source write and its outbox receipt use one SQL transaction. A scheduled v2 default handler drains up to five due rows every ten minutes; no new secret or external service is added.
- A failed in-process projection returns the normal source-save success while durable work stays pending with backoff. A worker retry and exact sync retry use the same idempotent projector.
- Synthetic PGNs are used in the P3-04 test suite. Public corpus metrics are not part of PR #189.
- No production migration, remote DB write, merge, deploy, or preview configuration change was performed.
- Local tests and fresh isolated PostgREST/PostgreSQL runs are not a hosted deployment verification. PR #189 has no GitHub CI result yet.
