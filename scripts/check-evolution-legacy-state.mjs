// Regression coverage for older/partial local Evolution snapshots used by DNA courses.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { Chess } = require('../public/vendor/veyra-rules/chess-compat.js');
const evo = await import('../dist/src/evolution-store.js');
const courses = await import('../dist/src/bot-courses.js');

const userId = 'legacy-course-user';
const empty = evo.createEmptyEvolutionState(userId);
const legacy = {
  ...empty,
  courseGames: [
    {
      id: 'legacy-blitz-1',
      playedAt: '2026-10-01T12:00:00.000Z',
      speed: 'blitz',
      split: 'train',
      // Old snapshots may not contain opportunities/errors/examples/strengths.
    },
    {
      id: 'legacy-rapid-1',
      playedAt: '2026-10-02T12:00:00.000Z',
      speed: 'rapid',
      split: 'train',
      opportunities: null,
      errors: undefined,
      examples: null,
      strengths: undefined,
    },
  ],
  lessonFollowUps: [
    {
      courseId: 'hanging-pieces-tactics',
      lessonId: 'tal-1',
      weaknessTag: 'hanging-pieces-tactics',
      completedAt: '2026-09-30T12:00:00.000Z',
      targetGames: 10,
      // trackedFingerprints and counters were absent in an early snapshot.
    },
  ],
  microLoop: { byDate: { '2026-10-01': null } },
};

const updated = evo.recordCourseScan(legacy, [], null);
assert.equal(updated.courseGames.length, 2);
assert.deepEqual(updated.courseGames[0].opportunities, []);
assert.deepEqual(updated.courseGames[0].errors, []);
assert.deepEqual(updated.courseGames[0].examples, []);
assert.deepEqual(updated.courseGames[0].strengths, []);
assert.deepEqual(updated.lessonFollowUps[0].trackedFingerprints, []);
assert.equal(updated.lessonFollowUps[0].cleanGamesCount, 0);

assert.doesNotThrow(() => courses.buildPersonalizedBotCourses({ evolutionState: legacy, ChessCtor: Chess }));
assert.doesNotThrow(() => evo.evaluateCourseGameFollowUps(legacy.lessonFollowUps, legacy.courseGames));

const latestLocal = {
  ...legacy,
  revision: 9,
  courseProgress: { 'hanging-pieces-tactics': { 'tal-1': true } },
};
const staleServer = { ...empty, revision: 2 };
const latestMerged = evo.mergeEvolutionStates(latestLocal, staleServer, userId);
assert.equal(latestMerged.revision, 9);
assert.equal(latestMerged.courseProgress['hanging-pieces-tactics']['tal-1'], true);

const hookSource = readFileSync(new URL('../src/use-player-evolution.ts', import.meta.url), 'utf8');
assert.match(hookSource, /const latestLocal = evolutionStateRef\.current\?\.userId === userId \? evolutionStateRef\.current : local;/);
assert.match(hookSource, /mergeEvolutionStates\(latestLocal, result\.state, userId\)/);

const merged = evo.mergeEvolutionStates(legacy, empty, userId);
assert.equal(merged.courseGames.length, 2);
assert.deepEqual(merged.microLoop.byDate['2026-10-01'], {});
assert.deepEqual(merged.lessonFollowUps[0].trackedFingerprints, []);

const previousStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
if (!previousStorage || previousStorage.configurable) {
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: () => JSON.stringify(legacy),
        setItem: () => {},
      },
    });
    const loaded = evo.loadLocalEvolutionState(userId);
    assert.deepEqual(loaded.courseGames[1].opportunities, []);
    assert.deepEqual(loaded.courseGames[1].examples, []);
    assert.deepEqual(loaded.lessonFollowUps[0].trackedFingerprints, []);
    assert.deepEqual(loaded.microLoop.byDate['2026-10-01'], {});
  } finally {
    if (previousStorage) Object.defineProperty(globalThis, 'localStorage', previousStorage);
    else delete globalThis.localStorage;
  }
}

console.log('check-evolution-legacy-state: PASS');
