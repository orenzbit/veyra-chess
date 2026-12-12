# Maia-2 personal candidate evaluation draft

Research-only, offline, stdlib Python. This harness evaluates one frozen base policy against one personal candidate. It does not train either policy, load Maia weights, invoke a chess engine, modify Chess DNA, or connect to product services. Run it only after Chess Memory Core acceptance; this draft does not authorize training.

## Tracks

1. **Style imitation:** compare base and personal legal-move distributions to human moves on the latest chronological whole-game holdout. A game never crosses the split. Exact legal-move keys are required and Maia four-decimal rounding is allowed within its maximum bound. Report NLL and top-1 rates with whole-game bootstrap uncertainty. Minimum: 20 holdout games and 200 positions.
2. **Measured task success:** pair human and personal-candidate binary outcomes on the same held-out task IDs, grouped by a validated bucket and time control. In a `weakness` group, the predeclared candidate target is `min(1, 1.5 × human success rate)`. A paired task bootstrap re-samples human/candidate outcomes together and recomputes the target each replicate; the reported interval is widened by a predeclared 95% Hoeffding bound so identical sparse pairs cannot create a false zero-width interval. Status is `TARGET_MET` only when the 95% interval for candidate minus target is wholly non-negative; `TARGET_MISSED` when wholly negative; otherwise `INCONCLUSIVE`. In a `strength` group, “same as me” is two-sided equivalence: the paired 95% interval for candidate minus human must fit wholly within the configured margin (default ±5 percentage points) to report `EQUIVALENT`; wholly outside means `NOT_EQUIVALENT`; overlap is `INCONCLUSIVE`.

A zero observed human success rate is labeled `UNINFORMATIVE_ZERO_BASELINE`, even if the candidate also scores zero. Task samples below 30 paired tasks per bucket/time control are `INSUFFICIENT_EVIDENCE`. A threshold-met report is still not evidence of a pass until provenance, bucket validation, time controls, target, interval width, and leakage are reviewed. The 1.5× target is a success-rate target capped at 100%, never an Elo multiplier. Outcomes are binary solved/not-solved; this evaluator does not convert wins/draws/losses into a fractional score or use binomial intervals for fractional observations.

## Inputs

`style-jsonl` rows:

```json
{"game_id":"opaque-game-1","date":"2026-01-02","position_id":"position-0001","legal_moves":["e2e4","d2d4"],"human_move":"e2e4","base":{"e2e4":0.7,"d2d4":0.3},"personal":{"e2e4":0.6,"d2d4":0.4}}
```

Supply probabilities for every legal move for both frozen artifacts at the same position, rating/context, and move encoding. Each `(game_id, position_id)` must be unique. Keep all games used for fitting either policy out of the held-out games. IDs should be stable and opaque; don't include usernames, PGNs, or FENs in reports. The split uses dates and defaults to the latest 20% of distinct games. This cannot prove that a public pretrained model never saw a game; provenance and overlap checks remain necessary.

`tasks-jsonl` rows:

```json
{"cohort":"weakness","bucket":"forks","time_control":"rapid","task_id":"opaque-task-1","human_success":false,"personal_success":true}
```

Each row records human and personal-candidate outcomes on the same held-out task. Task IDs must be unique within a bucket/time-control/cohort. Bucket definitions, measured weakness/strength labels, and time-control protocol must be frozen before evaluating candidates and reviewed by an independent source; the CLI cannot validate them. Provide separate rows for each required bucket and time control. `human_success` and `personal_success` must be booleans.

Pass base and personal artifact SHA-256 values. A required manifest pins both identities and hashes of the exact style/task JSONL inputs; the CLI recomputes and checks them. It also verifies the dataset digest and predeclared 1.5× cap and equivalence margin. This ties both tracks to the same immutable evidence set and candidate identity. It does not independently inspect the artifact bytes, so obtain artifact hashes directly from the frozen files and record source/commit/config with the manifest.

## Run

```sh
python research/maia2-personal-eval/make_synthetic_fixture.py
python research/maia2-personal-eval/evaluate.py \
  --style-jsonl research/maia2-personal-eval/fixtures/style_synthetic.jsonl \
  --tasks-jsonl research/maia2-personal-eval/fixtures/tasks_synthetic.jsonl \
  --manifest-json research/maia2-personal-eval/fixtures/manifest_synthetic.json \
  --base-artifact-id a301eb21e4d57b964cac04fd2db79c2ad340922fa45e34a257e7d3d21dceace1 \
  --personal-artifact-id d629144419019428723533e5a08b5c7d51c6e0bf46b6def8ab5d8a40408c2603
```

Fixtures contain abstract synthetic move labels and paired outcomes only. The weakness fixture encodes human 40/100 and candidate 60/100, so the point target is 60%; paired uncertainty can still make the result `INCONCLUSIVE`. The strength fixture is a synthetic exact match. These fixtures are not chess positions, real players, model outputs, measured weaknesses, or model results. Never use them to claim Maia feasibility or quality.

For future official evidence, create frozen base/personal aligned distributions and paired outcomes from a provenance-checked evaluation set. The manifest must pin SHA-256 values for both frozen artifacts and both input files, plus the predeclared evaluation settings. Record model/checkpoint hashes and full software/config identity. Upstream author clarification confirms the Maia-2 code and Rapid/Blitz checkpoints are MIT licensed, including conversion and commercial redistribution, subject to retaining copyright notices and MIT text ([source](https://github.com/CSSLab/maia2/issues/22#issuecomment-7319695888); author association `COLLABORATOR`). However, official weight downloads remain blocked by proxy HTTP 403 and no local checkpoint checksum is verified. The `chess` dependency remains GPL-3.0-or-later and conflicts with Veyra's MIT-only product dependency policy. This harness does not resolve artifact access, checksum, or dependency questions. Keep weights, GPL runtime code/dependencies, private raw PGNs, and credentials outside this repository and product runtime.

## Limits

Output labels all input as unauthenticated. Bootstrap intervals resample whole games or paired tasks. Rounded zero probabilities are floored at `1e-12` for finite NLL. The evaluator cannot authenticate artifacts/datasets, validate buckets/time controls, check target selection or public pretraining overlap, prove paired tasks were presented identically, or establish deployment performance. It is bounded to 100,000 input rows and at most 10,000 bootstrap replicates.
