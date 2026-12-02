# Phase 1 decisions

Use the existing PR 173 archive and revision-checked state API as the baseline. Inspect append, retrieval and confirmed reload before changing schema. Keep DNA analysis and PR 174 puzzle-specific code out of this patch.

Treat recorded PGNs, synthetic annotations, in-memory API fixtures, isolated SQL tests and authenticated end-to-end games as distinct evidence. A bounded game can satisfy legal move checks but a completed game requires a terminal board or a genuine game-ending event.

Private Monthly and the public monthly profile workflow require separate analysis. The latter runs on the third day of the month and opens a profile PR. This workflow does not establish server-driven first-of-month personal model promotion.
