import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './fixture.mjs';
import { makePlan } from './plan.mjs';
import { startRecord, inspect, advance } from './game.mjs';
// Synthetic scripted board, NOT chess rules. All adapters are local to tests.
function setup({ plies = 3, draw = false, black = false, cap = 240 } = {}) {
  const c = fixture();
  c.maxPlies = cap;
  if (black) c.openings[0].fen = c.openings[0].fen.replace(' w ', ' b ');
  const p = makePlan(c);
  const calls = [];
  const d = {
    rulesHash: c.rulesHash,
    engineHash: c.engineHash,
    createBoard(fen) {
      let n = 0;
      const first = fen.split(' ')[1];
      return {
        fen: () =>
          n
            ? fen.replace(
                / [wb] /,
                ` ${n % 2 ? (first === 'w' ? 'b' : 'w') : first} `,
              )
            : fen,
        turn: () => (n % 2 ? (first === 'w' ? 'b' : 'w') : first),
        moves: () => [{ from: 'a2', to: 'a1', promotion: 'n' }],
        move: (m) => {
          if (m.promotion !== 'n') return false;
          n++;
          return true;
        },
        isCheckmate: () => !draw && n === plies,
        isDraw: () => draw && n === plies,
      };
    },
    choose: async (x) => {
      calls.push(x);
      return { kind: 'move', uci: x.legalUci[0], spentMs: 1 };
    },
    measure: () => 0,
  };
  return { p, d, calls, r: startRecord(p, p.games[0].gameId) };
}
test('B: replay resume, black start, mate at cap, deterministic words', async () => {
  const { p, d, r, calls } = setup({ black: true, cap: 3 });
  const a = await advance(p, r, d, { maxSteps: 1 });
  const b = await advance(p, a.record, d, { maxSteps: 1 });
  const c = await advance(p, b.record, d, { maxSteps: 64 });
  assert.equal(c.view.reason, 'mate');
  assert.equal(c.view.result, '0-1');
  assert.equal(calls[0].side, 'b');
  assert.equal(calls[0].artifact.id, p.games[0].black);
  const words = calls.map((x) => x.word);
  calls.length = 0;
  const full = await advance(p, r, d, { maxSteps: 64 });
  assert.deepEqual(full, c);
  assert.deepEqual(
    calls.map((x) => x.word),
    words,
  );
  assert.equal(r.plies.length, 0);
  assert.equal(c.record.plies[0].cpLoss, 0);
});
test('B: draw, cap, timeout, adjudicator, invalid moves and history', async () => {
  for (const [opts, reason] of [
    [{ draw: true }, 'draw'],
    [{ cap: 1 }, 'plyLimit'],
  ]) {
    const { p, d, r } = setup(opts);
    const x = await advance(p, r, d, { maxSteps: 64 });
    assert.equal(x.view.reason, reason);
    if (reason === 'plyLimit') assert.equal(x.view.result, null);
  }
  const { p, d, r } = setup();
  d.choose = async () => ({
    kind: 'move',
    uci: 'a2a1n',
    spentMs: p.config.initialMs,
  });
  let x = await advance(p, r, d, { maxSteps: 1 });
  assert.equal(x.view.status, 'unresolvedFlag');
  assert.equal(x.record.plies.length, 0);
  d.flagResult = () => '0-1';
  assert.equal(inspect(p, x.record, d).result, '0-1');
  d.flagResult = () => '1-0';
  assert.throws(() => inspect(p, x.record, d));
  d.choose = async () => ({ kind: 'move', uci: 'a2a1q', spentMs: 1 });
  await assert.rejects(advance(p, r, d, { maxSteps: 1 }));
  assert.throws(() => inspect(p, { ...r, flagMs: 1 }, d));
  assert.throws(() => inspect(p, r, { ...d, engineHash: 'x' }));
});
test('B: pending chooser abort, late result, errors, malformed answer and bounded calls', async () => {
  const { p, d, r, calls } = setup();
  let resolve;
  const ac = new AbortController();
  d.choose = () =>
    new Promise((r) => {
      resolve = r;
      queueMicrotask(() => ac.abort());
    });
  const x = await advance(p, r, d, { maxSteps: 64, signal: ac.signal });
  assert.equal(x.interrupted, true);
  resolve({ kind: 'move', uci: 'a2a1n', spentMs: 1 });
  assert.deepEqual(x.record, r);
  d.choose = async () => {
    throw Error('private');
  };
  assert.equal((await advance(p, r, d, { maxSteps: 1 })).interrupted, true);
  d.choose = async () => null;
  await assert.rejects(advance(p, r, d, { maxSteps: 1 }));
  d.choose = async (x) => {
    calls.push(x);
    return { kind: 'move', uci: 'a2a1n', spentMs: 1 };
  };
  d.measure = () => {
    throw Error('private');
  };
  const y = await advance(p, r, d, { maxSteps: 1 });
  assert.equal(y.record.plies[0].cpLoss, null);
  assert.equal(calls.length, 1);
});
test('B: options and faulty board errors fail closed without raw messages', async () => {
  const { p, d, r } = setup();
  await assert.rejects(advance(p, r, d, { maxSteps: 1, extra: true }), {
    code: 'INVALID_GAME',
  });
  await assert.rejects(
    advance(p, r, d, {
      get maxSteps() {
        throw Error('private');
      },
    }),
    { code: 'INVALID_GAME' },
  );
  d.createBoard = () => {
    throw Error('private credentials');
  };
  await assert.rejects(advance(p, r, d, { maxSteps: 1 }), {
    code: 'INVALID_GAME',
    message: 'Invalid arena game',
  });
});
