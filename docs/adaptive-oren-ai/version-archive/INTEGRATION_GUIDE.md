# Integration guide (nothing is wired into the app yet)

1. Review and convert the SQL proposal into a migration; write the production adapter.
2. Construct `new BotVersionArchive(repo, session.user_id, runtime)` server-side only.
3. `runtime` must declare supported model, layer, move-selection and randomness versions, and `hashBlob(ref)` over the real stored bytes.
4. The existing bot code has no move-selection version constant and uses `Math.random`. Before pinning is meaningful: add a version constant, store model bytes immutably, and pass a seeded `rng` (matching `randomness.algorithm`) to `chooseAdaptiveBotMove`. No seeded generator is included here.
5. Call `startGame(gameId, seed)` once and `resumeGame(gameId)` afterwards.

The archive pins versions and verifies dependencies. It does not execute moves.
