# Chess Memory Phase 3 import evidence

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
