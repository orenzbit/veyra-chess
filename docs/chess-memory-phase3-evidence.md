# Chess Memory Phase 3 import evidence

## Incremental saved-game projection, candidate `b755468` (2026-12-06)

The normal signed-in `/api/sync` save now uses `save_user_game_with_limit`, which serializes a per-owner admission decision in PostgreSQL. It checks for an existing normalized PGN before enforcing the 500-game limit, so an identical retry at capacity returns the existing row; concurrent distinct saves cannot pass the final slot together. New source rows atomically create owner-scoped outbox work through a database trigger, and an identical retry of a legacy source row creates its missing outbox receipt in the same SQL transaction. The outbox is keyed by source UUID, so deleting and readding identical PGN content does not collide with a stale receipt.

Each `/api/sync` save attempts a bounded one-row projection immediately. A memory-write failure does not undo or turn the saved game into a failed upload; its durable outbox item remains pending with exponential backoff. The Netlify v2 default scheduled function runs every ten minutes and drains at most five due items, using per-row leases and read-back confirmation. It queries pending and expired-lease work separately so actively leased rows cannot occupy the bounded scan. The worker can recover without a later browser request. Exact retries and the worker share the idempotent saved-game projector. Bot-practice games remain private memory and are excluded from training; missing play time and time class remain null.

Local checks passed on frozen commit `b755468e8023d0dc3ac28384e9ddbdc8d0e42bbc`: `npm run check:chess-memory` (3 suites), `npm run check:sync-isolation` (2 suites), `npm run check:account-sync`, `node scripts/check-puzzle-sources.mjs`, `node scripts/check-netlify-bundle.mjs` (5 assertions), and `git diff --check`. Root also passed `npm run prebuild && npm run check` on the candidate. The outbox tests cover the normal sync handler, owner scoping, atomic capacity race, duplicate retry at the cap, failed projection followed by scheduled recovery without another client call, deletion/re-addition, legacy-source enqueue, bot exclusion, backoff, and lease starvation.

An independent verifier ran five fresh local PostgreSQL/PostgREST checks against the exact frozen SHA. They covered migration reapply, legacy RPC enqueue transaction/rollback, concurrent cap admission, scheduled recovery without client replay, and queue lease/retry lifecycle. Synthetic PGN fixtures only; this increment contains no public Chess.com corpus or corpus metrics. No hosted or production database was written.

## Server-side provider username binding, candidate `linked-account` (2026-12-05)

Chess.com status and import requests now read only the configured username field from that authenticated owner's `user_app_state`. A body or query username that differs from the saved value is rejected with `provider_account_mismatch` before status lookup or provider import; malformed values return `bad_username`, and a missing saved username returns `provider_account_not_linked`. Saved-game and DNA local ingestion remain available without a provider username. The focused API check covers mismatched and malformed request names, a missing account setting, owner binding, origin checks, and status DTO privacy, and the saved/DNA regression check still passes.

This binds history selection to the user-declared username in the saved settings. It does not verify control of that public Chess.com profile, and it does not use a private provider API. Incremental/recent public provider collection and Lichess ingestion remain later slices.

## Saved games and DNA decision backfill, candidate `2ae7eea` (2026-12-05)

The second isolated increment adds bounded, owner-scoped ingestion for saved `user_games` and current-version DNA analyses, plus per-ply decisions when the stored source PGN can be legally replayed and its move sequence matches the analysis. It retains bot-practice rows as private history while permanently excluding them from training. Legacy DNA analyses without a source PGN remain unavailable rather than receiving a reconstructed PGN. The existing engine, puzzle selection and course behavior are unchanged.

The focused local checks passed on the exact candidate: authenticated API/DTO checks; saved and DNA ingestion; restart and lost-checkpoint retry; source-order alias convergence; owner isolation; bot exclusion; per-ply replay alignment; malformed PGN quarantine/retry; provider URL collision recovery; puzzle-source checks; and Netlify bundle checks. Six independent native PostgREST/PostgreSQL checks also passed against the immutable SHA, including migration reapply, permissions, alias collision recovery, malformed-PGN replay, and interrupted-checkpoint counters. Draft publication follows this evidence.

The source alias rules keep locally uploaded and DNA sources unverified and ineligible for training. A verified public-provider record can be attached only after content comparison; conflicting content is preserved as a separate, ineligible row and cannot block later import pages. Same provider URL collisions retain separate aliases, including the verified public record and the conflicting local claim. Exact malformed PGN bytes can be retried idempotently, but malformed rows stay unverified and are not training data.

Account ownership is enforced by the authenticated session for storage. The import request currently accepts a Chess.com username for choosing public history; server-side binding of that username to the user's saved linked provider account remains an acceptance item before using this memory for personal training. This slice uses public provider history only and does not access private provider APIs. Incremental/recent-game collection and Lichess ingestion also remain future slices.

## Chess.com archive importer, candidate `a97988d`

The importer reads one bounded Chess.com page per authenticated request and persists both games and the continuation cursor to private owner-scoped tables. It uses a server-side lease and revision compare-and-set for checkpoint updates. A retry after writing games but before acknowledging a checkpoint is idempotent. Unknown provider metadata remains null; source PGNs that fail legal replay stay stored but are counted as unverified and are not legal training examples.

The independent local GoTrue/PostgREST/PostgreSQL exercise applied the migration to an isolated database and ran the normal import function against recorded `orenzbit-2026-10.pgn` provider responses. Results:

- 310 source entries persisted byte-for-byte across 16 checkpoints: 307 live and 3 daily games.
- The PGN headers cover 2026-09-30 through 2026-10-22 UTC. The fixture filename's October label is not a claim that every game's header date is in October.
- 308 games passed legal replay; 2 remain stored as unverified and are excluded from legal training inputs.
- Aggregate counts were 310 seen, 310 added, 0 duplicate, and 2 unverified. The two unverified rows are included in `games_added` because they were persisted for audit/retry; they are not usable legal games.
- The 5-game restart fixture also exercised lost responses before and after checkpoint, lease overlap, stale checkpoint CAS, account isolation, repeated source ID, and a distinct provider ID for the same moves. The retry resumed without browser state.
- A separate re-export fixture produced 3 seen, 2 added, 1 duplicate. Different provider IDs with the same moves remained distinct. Missing source time class stayed unknown.
- The API probe verified live-session owner binding, anonymous denial, foreign-origin denial, release and retry after Chess.com 429, and that private lease IDs/revisions/errors do not appear in public status DTOs.
- Focused pager and API smoke tests and Netlify CommonJS bundling passed on the candidate.

The public Chess.com archive endpoint could not be reached from the test environment: outbound proxy connection was denied before reaching Chess.com. No live provider request, hosted database write, preview configuration change, or deployment is represented by this evidence. Public-provider behavior still needs a bounded isolated run when network access is available.
