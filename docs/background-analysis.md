# Scheduled chess analysis
Use local tests and bounded logs. No model calls, changes to scoring or deployed resources.
- A VERIFIED • Traced main.ts and dna-fast-scan.ts to the browser worker and versioned chess-dna API. Preserve account and version boundaries.
- B VERIFIED • After A, run the same worker and report builder in Node to prepare games offline. Check real WASM against sequential review and warm reuse. Risk of runtime differences.
- C VERIFIED • After B, read complete matching games in main.ts to avoid review work. Reject stale or incomplete records and test fallback.
- D IMPLEMENTED • After B, schedule a single owner job with overlap protection. Check configuration, failures and build. Live execution needs configured credentials and deployment.

## Operations

The public main workflow runs daily at 03:17 UTC, by manual dispatch, or on main changes to the workflow or job endpoint. Disable it in Actions or set DNA_ENABLED=false. The standard Linux runner uses GitHub OIDC. No database key goes to GitHub. Supabase Edge verifies issuer, audience, signature, age, workflow, public repository ID, event and main branch before using the existing server handler. A digest pins the account matched against existing orenzbit reports. Keep repository write access restricted. The runner reads the same archive twice from one snapshot to verify persisted results. Free plans have usage limits.

The job selects up to 15 games per speed for the report, plus up to eight eligible daily reviews from yesterday (Asia/Jerusalem) in the fetched window (up to 180 fetched, subject to archive early stop, training exclusions apply only to DNA). It can become the latest report ahead of a custom manual report. It does not generate puzzles. Finished games remain available after interruption. The next run rechecks the archive and resumes at game granularity. The 60 minute timeout limits each run. Concurrent manual browser work may duplicate computation. Manual misses still use local analysis.

## Verification

Run npm ci, npm run build, node --test scripts/check-background.mjs and npm run check:dna-speed separately. Node 24 required for the CLI entry point. Tests use the shipped WASM and API handler with memory storage and simulated provider responses. Check the Actions run and the saved report for the intended account after activation. Verify closing the browser during the scheduled job, reopening a matching archive review, and checking that no engine worker starts on a hit. No live credentials or deployment used in local tests.

B evidence: 18 plies matched a sequential engine run. C: cachedReview rejected a different fingerprint, stale versions, truncated history and reversed moves. D: local build and six tests passed, workflow YAML parsed. Live scheduling and production latency unverified.

Existing speed suite: first run overlapped build, desktop 1.86x failed the 2x threshold. Isolated rerun passed all 4 groups (2.94x four workers, 2.44x two workers, eight games). This compares pre-existing parallelism to sequential search, not the incremental benefit of scheduling. Local cold/warm test 6583/9 ms with simulated storage. Logs in work/{build,final,speed,isolated}.log.

E IMPLEMENTED after C. Share dailyBatch between the scheduled job and daily page on main #202. Keep the existing ranking, verify cached move identity and fall back locally on missing entries. TypeScript and daily regression tests passed. Live activation BLOCKED by GitHub Actions configuration permissions. Use a standard Linux runner on the public repository only, with free database and site plans. Review account mapping and plan before activation.

F VERIFIED locally after E. Reproduced Guardian run 50320381121 (seven nested levels). Extracted prepareDailyCache without changing scanner policy. TypeScript and 20 checks passed including out-of-order rows, account change and offline fallback. Reproduce with npx tsc and node --test scripts/check-background.mjs scripts/check-daily-review.mjs.

G IMPLEMENTED. Replaced repository secrets with scoped GitHub identity. Verify the main deployment and scheduled run before claiming live results. Fixed stale archive and shared DNA source checks without dropping contract assertions.

H IMPLEMENTED. Netlify returned 401 for both deliveries. Restored the original site gate. Supabase Edge authenticates GitHub OIDC in the handler instead of accepting Supabase user JWTs. For deployment include index.ts from supabase/functions/chess-dna-job and job.mjs built from the repository root with the command below. Deploy both together with verify_jwt=false only while the signed GitHub identity check is enforced.

    node_modules/.bin/esbuild scripts/dna-job-handler.mjs --bundle --platform=node --format=esm --banner:js='import process from "node:process"; import { Buffer } from "node:buffer";' --outfile=work/job.mjs

H VERIFIED in production via run 50532210034, attempt 2. The first attempt rejected GitHub's immutable subject format. Edge version 2 matches both exact owner/repository subjects and retains issuer, repository ID, workflow, main ref, signature, event and expiry checks. 14 new and 20 reused, then 34 cache hits on replay. Database report 2026-12-19 19:55:26 UTC contained 29 DNA games and zero failures. Scheduled execution can start later than the requested cron minute. Unfocused local Chromium completed the final 17 of 18 plies with the real worker. Hidden/frozen tabs and manually initiated browser-only reviews after closing are outside this verification.
