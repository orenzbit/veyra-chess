import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fixture } from './fixture.mjs';
import { digest, makePlan, assertPlan, gamesFor, randomWord } from './plan.mjs';
test('A: cumulative stages, pinned color pairs, immutable independent config', () => {
  const c = fixture(),
    p = makePlan(c);
  assert.equal(assertPlan(p), true);
  for (const n of [12, 48, 96]) assert.equal(gamesFor(p, n).length, n);
  assert.equal(new Set(p.games.map((g) => g.gameId)).size, 96);
  for (let b = 0; b < 16; b++) {
    const a = p.games.slice(b * 6, b * 6 + 6);
    assert.equal(new Set(a.map((x) => x.seed)).size, 1);
    assert.equal(new Set(a.map((x) => x.fen)).size, 1);
    for (let i = 0; i < 6; i += 2) {
      assert.equal(a[i].white, a[i + 1].black);
      assert.equal(a[i].black, a[i + 1].white);
      assert.equal(
        a[i].gameId,
        p.planId + '-' + String(b * 6 + i).padStart(3, '0'),
      );
    }
  }
  assert.ok(Object.isFrozen(p.config.openings[0]));
  assert.ok(Object.isFrozen(gamesFor(p, 12)[0]));
  c.seed = 'new';
  assert.notEqual(makePlan(c).planId, p.planId);
  for (const change of [
    (c) => (c.speed = 'blitz'),
    (c) => (c.engineHash = '1'.repeat(64)),
    (c) => (c.active.hash = '2'.repeat(64)),
    (c) => (c.policy.alpha = 0.02),
  ]) {
    const d = fixture();
    change(d);
    assert.notEqual(makePlan(d).planId, p.planId);
  }
});
test('A: strict input and tamper rejection', () => {
  for (const change of [
    (c) => (c.active.id = c.control.id),
    (c) => (c.active.hash = c.control.hash),
    (c) => (c.openings[1].fen = c.openings[0].fen.replace('0 1', '1 2')),
    (c) => c.openings.pop(),
    (c) => (c.openings[0].fen = 'bad'),
    (c) => (c.policy.alpha = 0.9),
    (c) => (c.seed += '\n'),
    (c) => (c.extra = 1),
  ]) {
    const c = fixture();
    change(c);
    assert.throws(() => makePlan(c));
  }
  const p = structuredClone(makePlan(fixture()));
  p.games[0].white = 'bad';
  assert.throws(() => assertPlan(p));
  assert.throws(() => gamesFor(makePlan(fixture()), 13));
  assert.throws(() => randomWord('a'.repeat(64), -1));
  for (const x of [
    undefined,
    NaN,
    Infinity,
    new Date(),
    [, 1],
    { a: undefined },
    JSON.parse('{"__proto__":1}'),
    {
      get x() {
        throw Error('getter called');
      },
    },
  ])
    assert.throws(() => digest(x));
  const cyclic = {};
  cyclic.x = cyclic;
  assert.throws(() => digest(cyclic));
});
test('A: independent SHA and random vectors', () => {
  const sha = (s) => createHash('sha256').update(s).digest('hex');
  assert.equal(
    digest(null),
    '74234e98afe7498fb5daf1f36ac2d78acc339464f950703b8c019892f982b90b',
  );
  assert.equal(
    digest({ z: { b: 2, a: 1 }, a: [3] }),
    sha('{"a":[3],"z":{"a":1,"b":2}}'),
  );
  const seed = 'a'.repeat(64);
  for (const i of [0, 1, 29])
    assert.equal(
      randomWord(seed, i),
      parseInt(sha(JSON.stringify([seed, i])).slice(0, 8), 16),
    );
});
