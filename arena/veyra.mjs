// Server-only adapter. Engine and artifact identities come from the trusted
// loader, never from a spectator request or from the match plan itself.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Chess } from '../public/vendor/veyra-rules/chess-compat.js';
import { assertPlan } from './plan.mjs';
import { runSlice } from './coordinator.mjs';

export const rulesHash = createHash('sha256')
  .update(
    readFileSync(
      new URL('../public/vendor/veyra-rules/chess-compat.js', import.meta.url),
    ),
  )
  .digest('hex');

export function bindVeyraArena(
  plan,
  { engineHash, players, measure, flagResult },
) {
  assertPlan(plan);
  const c = plan.config;
  if (c.rulesHash !== rulesHash || engineHash !== c.engineHash)
    throw Error('Arena dependency mismatch');
  const selectors = new Map();
  for (const artifact of [c.active, c.candidate, c.control]) {
    const player = players.get(artifact.id);
    if (player?.hash !== artifact.hash || typeof player.choose !== 'function')
      throw Error('Arena player mismatch');
    selectors.set(artifact.id, player.choose.bind(player));
  }
  const deps = Object.freeze({
    rulesHash,
    engineHash,
    measure,
    flagResult,
    createBoard: (fen) => new Chess(fen),
    deadlineSignal: (ms) => AbortSignal.timeout(ms),
    choose: (args) => selectors.get(args.artifact.id)(args),
  });
  return {
    deps,
    run: (store, options) => runSlice(plan, store, deps, options),
  };
}
