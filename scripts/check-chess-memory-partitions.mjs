import assert from 'node:assert/strict';
import { auditPartitions } from './lib/chess-memory-partitions.mjs';

const start = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const unseen = '4k3/8/8/8/8/8/P7/4K3 w - - 0 50';
const game = n => ({ id: 'synthetic-' + n, start: n * 10, end: n * 10 + 5, verified: true, botPractice: false,
  timeClass: 'rapid', positions: [{ fenBefore: start, phase: 'opening' }] });
const games = Array.from({ length: 20 }, (_, i) => game(i + 1));
games[14].positions.push({ fenBefore: unseen, phase: 'endgame' });
games[15].positions.push({ fenBefore: unseen, phase: 'endgame' });
games[17].positions = [{ fenBefore: unseen.replace('0 50', '1 51'), phase: 'endgame' }];
games[18].positions = [{ fenBefore: start.replace('KQkq', 'kq'), phase: 'opening' }];
games[19].timeClass = null;
const rows = [...games, structuredClone(games[0]), { ...game(21), botPractice: true },
  { ...game(22), verified: false }, { ...game(23), start: null }, { ...game(24), positions: [] },
  { ...game(25), botPractice: undefined }];
const report = auditPartitions(rows);
assert.deepEqual(auditPartitions(rows.slice().reverse()), report);
assert.deepEqual(report.excluded, { duplicate: 1, practice: 1, unverified: 2, unknownTime: 1, noOwnerDecision: 1 });
assert.deepEqual([report.train.games, report.calibration.games, report.blind.games], [14, 3, 3]);
assert.equal(report.train.familiarDecisions, 0);
assert.equal(report.calibration.unseenDecisions, 2, 'a repeat within calibration is not earlier training evidence');
assert.equal(report.calibration.uniqueNew, 1);
assert.equal(report.blind.familiar.endgame, 1, 'calibration exposure counts, clocks and counters do not');
assert.equal(report.blind.unseenDecisions, 1, 'castling changes the position');
assert.equal(report.blind.speed.unknown, 1);
assert.equal(JSON.stringify(report).includes('synthetic-'), false);
assert.equal(JSON.stringify(report).includes('4k3'), false);
const tied = structuredClone(games);
tied[12].end = tied[14].start;
tied[14].end = tied[15].start;
const joined = auditPartitions(tied);
assert.equal(joined.train.games, 12, 'overlapping chain and equal timestamps must stay together');
assert.equal(joined.calibration.games, 5);
assert.equal(joined.timeGroups, 17);
assert.throws(() => auditPartitions(games.slice(0, 2)), /insufficient_separate_time_groups/);
assert.throws(() => auditPartitions([{ ...games[0], end: 300 }, ...games.slice(1)]), /insufficient_separate_time_groups/);
assert.throws(() => auditPartitions([...games, { ...game(1), verified: false }]), /conflicting_identity/);
assert.throws(() => auditPartitions([...games, { ...game(21), end: 1 }]), /finish_precedes_start/);
assert.throws(() => auditPartitions([...games, { ...game(21), timeClass: 'estimated' }]), /invalid_official_class/);
assert.throws(() => auditPartitions([...games, { ...game(21), positions: [{}] }]), /missing_move_facts/);
console.log('PASS: whole-game chronology, ties, exposure, exclusions and aggregate privacy.');
