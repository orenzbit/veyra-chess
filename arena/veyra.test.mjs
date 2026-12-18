import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture.mjs';
import { makePlan } from './plan.mjs';
import { advance, startRecord, inspect } from './game.mjs';
import { publicProgress, replayAt } from './views.mjs';
import { bindVeyraArena, rulesHash } from './veyra.mjs';
function setup(line, fen) {
  const config = { ...fixture(), rulesHash };
  if (fen) config.openings[0].fen = fen;
  else
    config.openings.forEach((o, i) => {
      const board = ['7k', '8', '5KQ1', '8', '8', '8', '8', '8'];
      const col = i % 4;
      board[6 - Math.floor(i / 4)] = (col || '') + 'P' + (7 - col);
      o.fen = board.join('/') + ' w - - 0 1';
    });
  const plan = makePlan(config);
  const players = new Map(
    [config.active, config.candidate, config.control].map((a) => [
      a.id,
      {
        ...a,
        choose: ({ ply }) => ({ kind: 'move', uci: line[ply], spentMs: 10 }),
      },
    ]),
  );
  const loader = { players, engineHash: config.engineHash };
  return { plan, loader, ...bindVeyraArena(plan, loader) };
}
test('Veyra rules: twelve paired games, mate, rewind, aggregate progress and extension', async () => {
  const { plan, run, deps, loader } = setup(['g6g7']);
  loader.players.clear();
  assert.throws(() => bindVeyraArena(plan, loader), /player mismatch/);
  let state = null;
  const store = {
    read: async () => structuredClone(state),
    compareAndSwap: async (_, old, next) => {
      if (old !== (state?.revision ?? null)) return false;
      state = structuredClone(next);
      return true;
    },
  };
  const step = () =>
    run(store, { worker: 'local', now: Date.now, ttlMs: 10000, maxSteps: 4 });
  await step();
  for (let i = 0; i < 12; i++) await step();
  assert.equal(publicProgress(plan, state, deps).completed, 12);
  const id = state.rows[0].gameId;
  assert.equal(replayAt(plan, state, id, 0, deps).result, null);
  assert.equal(replayAt(plan, state, id, 1, deps).result, '1-0');
  assert.equal((await step()).status, 'extended');
  assert.equal(state.stage, 48);
});
test('Veyra rules: repetition survives checkpoint, one board per slice', async () => {
  const { plan, deps } = setup(
    ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8'],
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  );
  const g = plan.games.find((g) => g.fen.startsWith('rnb'));
  let count = 0;
  const d = {
    ...deps,
    createBoard: (fen) => {
      count++;
      return deps.createBoard(fen);
    },
  };
  const a = await advance(plan, startRecord(plan, g.gameId), d, {
    maxSteps: 4,
  });
  const b = await advance(plan, structuredClone(a.record), d, { maxSteps: 4 });
  assert.equal(count, 2);
  assert.equal(b.view.reason, 'draw');
  assert.equal(b.view.plyCount, 8);
  assert.deepEqual(inspect(plan, b.record, deps), b.view);
});
test('Full standard game resumes to black mate without revealing the result early', async () => {
  const { plan, deps } = setup(
    ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  );
  const g = plan.games.find((game) => game.fen.startsWith('rnb'));
  const r = startRecord(plan, g.gameId);
  const first = await advance(plan, r, deps, { maxSteps: 3 });
  assert.equal(first.view.result, null);
  const resumed = await advance(
    plan,
    JSON.parse(JSON.stringify(first.record)),
    deps,
    { maxSteps: 1 },
  );
  assert.equal(resumed.view.result, '0-1');
  assert.equal(resumed.view.reason, 'mate');
  assert.deepEqual(resumed, await advance(plan, r, deps, { maxSteps: 64 }));
});
