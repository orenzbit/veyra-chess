# Evolution Arena

This directory adapts the supplied DS4 submission for a private Node 24 worker. Run `npm run check:arena` from the repository root. The suite uses the committed Veyra chess rules. No network, production credentials, additional packages or deployment are required.

Build a schedule with `makePlan` from plan.mjs using the exported `rulesHash` from veyra.mjs. Use `bindVeyraArena(plan, loader)` once per immutable schedule. The trusted loader supplies an engine digest and a Map of active, candidate and control IDs to objects with a hash and a cooperative async choose function. Verify actual artifact bytes in that loader. A matching label alone cannot authenticate a model. Use a killable worker for CPU-bound selectors. A JS abort signal cannot preempt synchronous execution.

Call `run(store, {worker, now: Date.now, ttlMs, maxSteps})` for bounded work. Scope the store to an authenticated owner and run before calling. It must support read(planId) and atomic compareAndSwap(planId, expectedRevision, next), with null denoting initial insertion. Always reread after uncertain writes. The tests supply an in-memory store. The server persistence adapter and scheduling remain open.

Use publicProgress for aggregate counters. Authorize ownerSummary and replayAt separately. Reports, raw records and game state are private. Each stage includes direct and fixed-control games. Twelve games are a smoke test only. Capped games and unresolved flags carry no score. Never use a verdict alone to replace a bot.

The Veyra tests use scripted choices, including a complete game from the standard opening and threefold repetition after restoration. The long competition stress tests use a synthetic board. No strength, style or deployment claim follows from them.
