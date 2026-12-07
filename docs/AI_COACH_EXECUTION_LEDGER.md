# Veyra AI Coach execution ledger

Updated 2026-12-06. Track exact acceptance criteria, commit and CI evidence. A green CI is evidence for that revision only, not release approval. No production merge, deploy, migration or real credentials without owner approval. Never change Chess DNA, Adaptive Oren bot or arrows for this feature.

Approved: BOTH chat and proactive; HYBRID persistent and optional private sessions; MANUAL provider; BYOK; chess engine + LLM, no benchmark cutoff.

| ID | Task / dependencies | Acceptance gate | State / evidence |
|---|---|---|---|
| AC-00 | Security | SSRF, encryption, role allowlist, caps | VERIFIED at #181 7dedd276eaad5b7fc198479f27798fd790e21f59; Actions 47532425694, 47532425696 |
| AC-01 | Adapter registry / 00 | Single selected adapter, no fallback, normalized usage | VERIFIED mocked at #182 0e15cf049bc10448eef9d4924d8a52d6f1c55645; Actions 47568743805, 47568743862 |
| AC-02 | Chess evidence / 01 | Bounded search, real rules, cache | VERIFIED injected engine at #182; real engine quality remains unverified |
| AC-03 | BYOK / 00,01 | Owner CRUD, encrypted keys, isolated SQL | VERIFIED at #183 2891098188a7f58609f97e91f3b190a274e84595; Actions 47570850996,47570851120 |
| AC-04 | Chat and memory foundation / 02,03 | Scoped history, private-only no persistence, consent, quota | VERIFIED mocked and isolated SQL at #184 1e784f0c6dc186870e049b1400200dec4871a346; Actions 47574543251,47574543269 |
| AC-05 | UI / 04 | Connect/test/select, privacy, chats, mobile | IMPLEMENTED #186 77ae249c208995fb73e0f5bea2afc53c6370785e, general CI passed Actions 47575200195,47575200174; dedicated UI interaction coverage pending |
| AC-06 | Privacy consistency / 04,05 | Block unsaved privacy and reject stale provider/mode/sharing before quota, memory or provider | IMPLEMENTED in current increment; new CI and browser test pending |
| AC-07 | Private sessions / 04,06 | Per-conversation private mode; ephemeral bounded history, no persistence/old memory | NOT_STARTED |
| AC-08 | Chess benchmark / 02 | Verified fixtures, optional 5-case single-call screening, separate 500-case development corpus, independent grading | NOT_STARTED |
| AC-09 | Response integrity / 02,08 | Structured recommendations, verify sequential variations, suppress unsupported moves, assess explanation quality | NOT_STARTED; current UCI regex warning insufficient |
| AC-10 | Usage / 04,08 | All provider calls quota-bound, deduplication, one active request per conversation, unknown usage visible, latency and tokens measured | PARTIAL: chat limits implemented |
| AC-11 | Native adapters / 00,01 | Gemini and Anthropic fixtures, approved real tests; model discovery | NOT_STARTED |
| AC-12 | Knowledge admin / 04 | Draft/publish/versions/rollback/retrieval and permission tests | NOT_STARTED; static library exists |
| AC-13 | Long-term memory / 04,07 | Approved proposals, editing and deletion, privacy races | NOT_STARTED |
| AC-14 | Proactive coaching / 08,09,10 | Opt-in plan from verified DNA, progress-aware next step, no hidden provider calls | IMPLEMENTED V1 in this PR: deterministic local plan, manual refresh, lesson prompt; browser + settings tests pending. Background scheduler, model-generated plan narration and game-outcome reassessment remain NOT_STARTED |
| AC-15 | Release / all | Real provider approved isolated environment, actual engine/browser, isolation, performance, rollback | BLOCKED by prior gates and approval |

## Execution rules

Each task: inspect existing code, specify acceptance gate, implement isolated change, self-review adversarially, run unit/integration/negative/browser/regression tests as appropriate. Repeat critical suites five times when useful, but distinguish repeats from independent tests. Record failures, fixes, exact run URLs and remaining limitations. Never label code as verified merely because written. No paid services or user quota in automated tests. Check final PR base and dependencies, no merging without approval. Sources: https://github.com/orenzbit/veyra-chess/pulls and https://github.com/orenzbit/veyra-chess/actions .

Outstanding release risks: in-flight consent/deletion races; quota on connection tests; request idempotency; private conversation follow-ups; provider retention; real engine score perspective and quality; native compatibility. Do not claim those are solved. Merge order: #181, #182, #183, #184, #186, then this increment (review stacked diffs and retarget bases). #185 is superseded.

## AC-06 and AC-07 follow-up

AC-06: VERIFIED at #187 b8b285ba355493c8ccee17c593e74bafdd7fe7f4, Actions 47576897288 and 47576897250 (both success; browser mock and repeated server tests). AC-07: IMPLEMENTED partially: current global Private Only mode sends up to six 600-character turns from browser RAM, no saved notes or conversation, no persistent transcript. Per-conversation toggle remains outstanding. Current increment also checks owner IDs on returned chat rows, strips wire message extras, refuses provider action calls, redacts exact selected credential when at least 8 characters, rechecks consent before outbound and persistence. All new gates awaiting CI. Recheck reduces but cannot eliminate simultaneous cross-tab race; provider retention and short/encoded/unknown secrets remain limitations. No production release.

### Failed CI and correction

Initial #188 CI 47578412955 failed on stale-consent error mapping (502 instead of 409; the provider call was prevented). The generic safe error shadowed the specific allowlisted code. Corrected ordering; rerun required. Also found that the real WASM wrapper exposes its node count as raw.nodes, while AI evidence read result.nodes; this caused actual engine evidence to be omitted by the prompt allowlist. Corrected AI wrapper only; added real-WASM three-position regression including independently checked mate in one for both colors, a second private browser turn, and forged-owner chat/delete checks. All pending new CI.

## AC-14 Proactive Coach V1

V1 reuses the existing src/dna-plan.ts engine already used by Learn; it does not create a competing diagnosis algorithm or modify Chess DNA. The ai_settings.proactive_enabled column already exists and is persisted by the current connection settings endpoint, so no Supabase migration is needed. The AI Coach UI exposes an opt-in switch. Only after saving it, the page reads the authenticated user's latest /api/chess-dna?action=latest report and the static repertoire file. The browser computes a plan using the same deterministic DNA plan function and learnProgress.done; it requires at least 5 analysed games before calling the plan personalised. Completed opening practice/endgame nodes are skipped. The UI shows the focus, evidence sentence, progress and up to three unfinished goals. A user can prefill a general lesson question; no provider call occurs until the user explicitly presses Send. Personal DNA is not included in that generic prompt. The model only receives DNA/board context under the existing separate shareChessContext permission. Refresh recomputes from the latest saved DNA report. No background jobs, scheduled AI calls, hidden provider usage, or autonomous API requests are part of V1. Future phases: verified game-outcome reassessment, opt-in bounded model-generated coaching summaries, and background scheduling with quota/idempotency controls.
