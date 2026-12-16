# Phase 1 decisions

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
