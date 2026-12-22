# Legends style lab: results (infrastructure only)

**No historical fidelity is claimed.** Training and distribution rights are unproven for all 12 players, so no profile was trained on their games. Every accuracy number below comes from synthetic players with known hidden preferences.

## Reproduce (Node 22)
1. `npm ci && npm run build`
2. `npm run check:legends-style` (quick, about 15 s)
3. `npm run legends-style:manifest` (audit of the committed PGNs, several minutes)
4. `npm run legends-style:generate` (about 45 min on one core), then `npm run legends-style:rounds`
5. `node scripts/legends-style/bench.mjs`

The holdout was opened once (`holdout.json`); the script refuses to overwrite it.

## Protocol (fixed before round 0)
- Primary: mean over players of Top-1(own profile) minus Top-1(population profile), ply >= 20, positions with 2+ candidates.
- Accept a change only if the paired group bootstrap 95% CI lower bound of the gain is > 0. Stop after two rejections.
- Quality gate: 60 cp of the best move at the same completed depth; no allowed mate in one; a proven mate is never given up.
- Seed 20261222. Split 60/20/20 by game group. 24 games per player.

## Rounds (validation, 245 positions)
| Version | Hypothesis | Change | Primary before and after | 95% CI of gain | Decision |
|---|---|---|---|---|---|
| v0 | baseline | lambda 5, one weight vector | 0.0029 | | kept |
| R1 | over-shrinkage | lambda 1 | 0.0029 to 0.0191 | [0.000, 0.047] | rejected (lower bound not > 0) |
| R2 | phase matters | separate phase weights (lambda 5) | 0.0029 to 0.0264 | [-0.017, 0.088] | rejected |

## Holdout (20 games, 241 positions, frozen v0)
| Model | Top-1 | Top-3 | NLL |
|---|---|---|---|
| own profile | 21.6% | 41.4% | 2.40 |
| population | 16.0% | 39.8% | 2.55 |
| wrong player's profile | 7.1% | 29.0% | 2.78 |
| engine, no style | 11.4% | 30.7% | 2.56 |
| shipping engine, no book, depth 1, 5 seeds | 5.2% | n/a | n/a |

Primary: +5.7 points, 95% CI [0.8, 10.1]. Validation: +0.3 points, CI [-5.3, 15.4]. The signal is weak and unstable.

| Synthetic player | Positions / games | Own | Population | Own minus population, 95% CI (points) |
|---|---|---|---|---|
| attack | 49 / 4 | 38.8% | 28.6% | [4.0, 14.8] |
| quiet | 62 / 5 | 32.3% | 24.2% | [-3.4, 19.4] |
| trade | 80 / 7 | 10.6% | 6.3% | [-5.3, 13.6] |
| null (no preference) | 50 / 4 | 9.0% | 9.0% | [-5.9, 7.7] |

Colour, phase and opening cuts are in `holdout.json`.

## Time and safety (60 synthetic positions, `bench.json`)
| | p50 / p95 ms | mean / p95 loss cp | illegal, missed mate, into mate |
|---|---|---|---|
| gated style, depth 2 | 670 / 1504 | 0.7 / 10 | 0, 0, 0 |
| shipping engine, depth 2 | 207 / 367 | 36 / 220 | 0, 0, 0 |

Peak RSS 149 MB. Loss is scored by the research ranking itself, so the gated row is favoured by construction. The research search is about 3 to 4 times slower.

## Limits
- Coverage of the target move is 100% only because synthetic players choose from the gated candidates. Real games will be lower.
- The existing-engine row is biased the same way and has no synthetic profiles. It is not a fair strength comparison.
- Synthetic players share the model's features, the easiest possible case.
- Worst case seen: validation `attack` profile scored below the population (25.0% vs 27.6%, 3 games); `trade` stays near 10% on holdout.
- No cuts by period or time control: synthetic games have none.
- Mate safety is limited to the search horizon (mate in one for defence).
- Worker failure, cancel and late replies are covered by the unchanged `check:bot-worker`; the research code is not wired into the Worker.
- Identity "initial only" matches (most of Carlsen, Nakamura, Anand) need manual validation.

## Blocked
All 12: Anand, Anderssen, Capablanca, Carlsen, Fischer, Karpov, Kasparov, Marshall, Morphy, Nakamura, Judit Polgar, Tal. To unblock a player, record a licence reference and set `training: 'granted'` in `scripts/legends-style/players.mjs`. No real-data training entry point exists yet.

## Fixed during development
- Capture search grew without bound and left positions with no candidates: tail limited to 3 plies.
- Same-initial different people and team games were accepted: now rejected.
- A result given only in the movetext was recorded as unknown.
