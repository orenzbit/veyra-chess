# Chess Memory Phase 3 plan and status

Last reviewed: 2026-12-06. Branch: `codex/chess-memory-incremental`, based on PR #180 commit `a8448f0d568981de612a9d360cda0b545ab2339c`.

## Original acceptance and scope

Phase 3's original acceptance is an authenticated, resumable private game-memory path: bounded provider archive imports; durable source PGNs and only metadata actually present; owner isolation; retry without duplicate memory; saved uploads and DNA analyses joining the same per-user index; and legal, source-aligned decisions only. A source that cannot be verified or replayed stays ineligible. Existing engine, puzzle selection, course behavior, and production data are outside this phase's current changes.

The current slice adds incremental projection after the existing normal `/api/sync` saved-game write. It uses a transaction-backed per-owner 500-game limit and durable outbox, then a bounded scheduled worker. It does not implement incremental public-provider collection, Lichess import, UI changes, engine/training consumption, or hosted setup. Public provider account names are user-declared saved settings; the code does not prove ownership of those public profiles.

## Fixed work items

### P3-01 — Bounded Chess.com history import

- **State:** IMPLEMENTED; recorded-source behavior verified locally. Live provider coverage remains blocked by the outbound proxy.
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

- **State:** VERIFIED on frozen code SHA `b755468e8023d0dc3ac28384e9ddbdc8d0e42bbc` in local checks and five independent native database runs; stacked draft [PR #189](https://github.com/orenzbit/veyra-chess/pull/189) is open, hosted CI is pending.
- **Work / reason:** Ensure every normal saved-game write can update memory without relying on the completed historical cursor or a later client request.
- **Files:** `netlify/functions/sync.mjs`, `netlify/functions/lib/chess-memory-local.mjs`, `netlify/functions/lib/chess-memory-saved-outbox.mjs`, `netlify/functions/chess-memory-saved-outbox-hourly.mjs`, `supabase/migrations/20261206100000_chess_memory_saved_outbox.sql`, `scripts/check-chess-memory-outbox.mjs`.
- **Depends on:** PR #180; frozen code candidate `b755468e8023d0dc3ac28384e9ddbdc8d0e42bbc`; stacked draft PR #189.
- **Do not change:** Saved-game capacity (500), browser roles' table access, historical checkpoint semantics, or production database.
- **Risk:** The migration must be applied before deployment. The worker processes at most five rows per ten-minute run, so sustained load beyond that rate can build backlog. Only saved-row writes through the RPC receive the per-owner atomic cap.
- **Acceptance / evidence:** Same-PGN resend at cap; concurrent distinct and identical submissions at the cap; source/outbox transaction rollback; worker retry without client traffic; lease expiry/backoff; delete/readd and legacy-row queue repair; bot remains excluded; unknown time metadata remains null. Local and five independent fresh native DB checks passed. See the evidence document; no corpus data is part of this slice.

### P3-05 — Lichess history import

- **State:** NOT_STARTED.
- **Work / reason:** Add public Lichess history to the private memory through a source-specific bounded pager and cursor.
- **Files:** Planned new memory source adapter/checkpoint code; existing `netlify/functions/lib/chess-memory-local.mjs` and migrations only after contract review.
- **Depends on:** P3-04 and a reviewed cursor contract with Sol.
- **Do not change:** Existing `fetchLichessPage` puzzle behavior; use a separate memory NDJSON pager.
- **Risk:** Lichess game feeds can share millisecond timestamps; invalid headers, partial NDJSON, or same-time cohorts larger than the bounded overlap must not silently advance the cursor. Time-control speed labels and clock units must not be invented.
- **Acceptance / evidence:** Controlled pages with tied `createdAt` and IDs; no omitted or repeated game across a cursor boundary; transport/truncation retry preserves cursor; authoritative nested player identity; exact canonical URL alias and per-provider checkpoints; legal and unverified/variant policy; PGN/clock roundtrip through isolated Postgres.

### P3-06 — Integrated Phase 3 acceptance

- **State:** NOT_STARTED.
- **Work / reason:** Confirm import, backfill, retries, metadata, and account isolation compose through the intended authenticated flow.
- **Files:** Phase 3 API, source adapters, migrations, and documented tests.
- **Depends on:** P3-01 through P3-05.
- **Do not change:** Engine behavior, puzzle selection, production setup, or deployment without the required approval.
- **Risk:** Provider outages and unavailable source PGNs may leave records explicitly unverified; that must remain visible and excluded from training.
- **Acceptance / evidence:** Independent local API/database checks, owner-switch checks, retry under failure, source-count reconciliation, and a clear boundary between recorded fixtures and live-provider coverage.

## Decisions and verification limits

- The normal saved-game source write and its outbox receipt use one SQL transaction. A scheduled v2 default handler drains up to five due rows every ten minutes; no new secret or external service is added.
- A failed in-process projection returns the normal source-save success while durable work stays pending with backoff. A worker retry and exact sync retry use the same idempotent projector.
- Synthetic PGNs are used in the P3-04 test suite. Public corpus metrics are not part of PR #189.
- No production migration, remote DB write, merge, deploy, or preview configuration change was performed.
- Local tests and fresh isolated PostgREST/PostgreSQL runs are not a hosted deployment verification. PR #189 has no GitHub CI result yet.
