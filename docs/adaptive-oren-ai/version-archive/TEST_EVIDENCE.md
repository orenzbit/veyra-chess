# Test evidence (2026-12-22, Node 22.23.5)

| Command | Result |
|---|---|
| `npm run check:bot-archive` | 35 passed, 0 failed (in-memory and PGlite; PGlite is one connection) |
| `bash scripts/check-bot-version-archive-concurrency.sh` (non-root) | 5/5 rounds passed, local PostgreSQL 16, multiple connections |
| `npm run build`, `npm run check` | passed |
| `npm run check:release` | interrupted during `check:evolution` (long run); every earlier step had passed |
| `check:evolution`, `check:dna-speed`, `check:private-monthly`, `check:private-monthly-site`, `check:bot-archive`, `check:offline-cache` | rerun separately, all passed |
| `bash scripts/check-supabase-migration.sh` | BLOCKED: postgres:17 image not reachable |

## Defects found in self-review and fixed
1. A damaged stored artifact made `list()` fail and hid the whole history.
2. The SQL pin function accepted a non-active version or a wrong checksum.
3. `list()` issued one query per version.

One `check:offline-cache` failure came from a stale local `dist`; it passed after a clean rebuild.

Self-review is by the author and is not an independent review.
