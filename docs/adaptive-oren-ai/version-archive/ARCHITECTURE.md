# Bot version archive: architecture

| File | Role |
|---|---|
| `src/bot-archive/schema.ts` | Artifact type, strict allowlist validation, canonical JSON, SHA-256 |
| `src/bot-archive/repository.ts` | Storage contract and in-memory test adapter |
| `src/bot-archive/archive.ts` | Owner-bound service: save, approve, block, activate, roll back, pin |
| `src/bot-archive/milestones.ts` | Pure milestone evaluation |
| `supabase/proposals/bot-version-archive.sql` | Proposed tables and atomic functions (not a migration) |
| `scripts/lib/bot-archive-pg-adapter.mjs` | Local test adapter over the proposal |

Artifacts are immutable. Status, active version, audit events and game pins are stored beside them.
Every change is a compare-and-swap on a per-owner revision and writes its audit event in the same transaction.

Lifecycle: `candidate -> approved | blocked`, `approved -> blocked`. Blocked is final.
The first saved version is recorded as `firstVersionId`. No delete operation exists.

## Guarantees that depend on a transactional database
Durability, atomicity across server instances, concurrent writers, update protection and browser-role denial.
The in-memory adapter provides none of these beyond one JavaScript process.
