# Decisions

1. Based on PR #193 head (9900087), as a stacked draft.
2. A separate module: existing `AdaptiveBotSnapshot` and `user_evolution_state` hold mutable working state, not an archive. Nothing existing was changed or replaced.
3. SQL is a proposal outside `supabase/migrations`, so tooling cannot apply it.
4. `null` means unavailable. Every field is required; unknown fields are rejected.
5. Owner identity is the storage partition, not part of the portable artifact.
6. Approval needs `qualityGateEvidenceRef`. The archive records the reference; it does not run or verify the gate.
7. Rollback targets must be approved and previously active.
8. Blocking the active version is refused; switch first.
9. A game pinned to a version that is later blocked fails with `BLOCKED`. No substitute is chosen. **Owner may want to change this.**
10. The same game ID always returns its original pin.
11. Milestones: observed reduction >= 45% and lower 95% bound >= 25% (Katz log risk ratio), same metric, dataset, engine and time class, minimum sample sizes, and general score non-inferiority with margin 0.05. Thresholds are versioned and are engineering defaults, not validated research values.
