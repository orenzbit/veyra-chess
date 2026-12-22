# Legends style lab: plan and status

Base: main `6b23e1010bc576aaf5128688ee816b510e6f41c9`. Checked 2026-12-22: PR #204 (draft, head `35104d78`) and PR #192 (head `7a6f4ae4`) open; neither merged, copied or pushed to.
No `AGENTS.md` or `CLAUDE.md` exists in this main.

| ID | Goal | Files | Depends on | Bounds and risks | Acceptance | Output | Status |
|---|---|---|---|---|---|---|---|
| L00 | Baseline and map | this file | main | read only | SHA verified; baseline bot checks pass | this file | COMPLETED |
| L01 | Provenance, cleaning, block | pgn, players, build-manifest | committed PGN | no moves or profiles exported; initials are ambiguous | manifest; all 12 blocked | manifest.json | IMPLEMENTED; rights BLOCKED for all 12 |
| L02 | Split and baselines | split, evaluate | L01 code | synthetic only | disjoint groups; prefix and transposition tests | rounds.json | VERIFIED (synthetic) |
| L03 | Gated style model | search, style | rules bundle | shallow search (depth 1-2) | mate, draw, promotion, profile tests | check.mjs | VERIFIED (synthetic) |
| L04 | Improvement rounds | evaluate | L02, L03 | validation only | stopped after two rejections; holdout once | rounds.json, holdout.json | COMPLETED |
| L05 | Metrics and failure tests | check, bench | L04 | no real-player evidence | 0 illegal, 0 mate-gate violations | bench.json | VERIFIED (synthetic) |
| L06 | App connection | none under `src/` | evidence from real licensed data | insufficient evidence | isolation test | research stays isolated; no flag, no default change | BLOCKED |
| L07 | Delivery | package.json scripts | L00-L05 | draft PR only | build and bot checks pass | draft PR | IMPLEMENTED |

## Code map (read, not changed)
- `src/main.ts` calls `bot-worker-client` with `enhancedStrength: true`, so live play uses the enhanced search in `src/bot-engine.ts`.
- `src/bot-worker.ts` rebuilds the board from FEN only, so the live bot cannot see repetition history.
- A book move is returned before any search, so it is not tactically filtered.
- On timeout the last completed depth is played; depth 1 always completes and has no quiescence.
- The historical profile builder writes `public/data/bots/`. It was not run.
- Existing profiles' openings were built from the committed PGNs. Overlap with a future holdout cannot be excluded: compare without book, or rebuild the book from train only.

## Overlap with open PRs
- #204 changes `src/bot-engine.ts`, `src/main.ts` and many others; this branch changes neither.
- #204 adds its own PGN audit script and report; this branch adds separate files. No dependency. If both edit `package.json`, rebase whichever merges second.
- #192: no dependency.
