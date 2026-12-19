// Aggregate-only inventory for a frozen corpus. No labels, scores or model
// inputs are returned. A partition boundary never bisects an active game.
import { isDeepStrictEqual } from 'node:util';

const classes = ['rapid', 'blitz', 'bullet', 'classical', 'daily', 'unknown'];
const emptyPhases = () => ({ opening: 0, middlegame: 0, endgame: 0 });
const timestamp = value => Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000;
function requireFact(ok, code) { if (!ok) throw new Error(code); }

function inventory(games, earlier) {
  const positions = new Set();
  const phases = emptyPhases(), familiar = emptyPhases();
  const speed = Object.fromEntries(classes.map(key => [key, 0]));
  let decisions = 0, repeated = 0;
  for (const game of games) {
    const key = game.timeClass ?? 'unknown';
    requireFact(classes.includes(key), 'invalid_official_class');
    speed[key]++;
    for (const { fenBefore, phase } of game.positions) {
      requireFact(Object.hasOwn(phases, phase) && typeof fenBefore === 'string', 'missing_move_facts');
      const fields = fenBefore.split(' ');
      requireFact(fields.length === 6 && fields[0].split('/').length === 8 &&
        /^[wb]$/.test(fields[1]) && fields[2], 'bad_position');
      // Conservative exposure test only. Even a different en passant right
      // cannot make an otherwise familiar board count as a new position.
      const board = fields.slice(0, 3).join(' ');
      decisions++;
      phases[phase]++;
      if (earlier.has(board)) { repeated++; familiar[phase]++; }
      positions.add(board);
    }
  }
  const uniqueNew = [...positions].filter(board => !earlier.has(board)).length;
  for (const board of positions) earlier.add(board);
  return { games: games.length, decisions, speed, phases, familiar,
    familiarDecisions: repeated, unseenDecisions: decisions - repeated, uniqueNew };
}

export function auditPartitions(records) {
  const seen = new Map(), accepted = [];
  const excluded = { duplicate: 0, practice: 0, unverified: 0, noOwnerDecision: 0, unknownTime: 0 };
  for (const record of records) {
    requireFact(typeof record?.id === 'string' && record.id.trim(), 'missing_identity');
    if (seen.has(record.id)) {
      requireFact(isDeepStrictEqual(record, seen.get(record.id)), 'conflicting_identity');
      excluded.duplicate++;
      continue;
    }
    seen.set(record.id, record);
    if (record.botPractice === true) { excluded.practice++; continue; }
    if (record.verified !== true || record.botPractice !== false) { excluded.unverified++; continue; }
    requireFact(Array.isArray(record.positions), 'missing_move_facts');
    if (!record.positions.length) { excluded.noOwnerDecision++; continue; }
    if (!timestamp(record.start) || !timestamp(record.end)) { excluded.unknownTime++; continue; }
    requireFact(record.end >= record.start, 'finish_precedes_start');
    accepted.push(record);
  }
  accepted.sort((a, b) => a.start - b.start || a.end - b.end);
  const boundaries = [];
  let finish = 0;
  for (const [index, game] of accepted.entries()) {
    if (index && game.start > finish) boundaries.push(index);
    finish = Math.max(finish, game.end);
  }
  requireFact(boundaries.length >= 2, 'insufficient_separate_time_groups');
  // Nearest whole-game prefix, choosing the earlier cut on a tie. Select by
  // count alone before reading any board, move phase or official speed.
  const nearest = (options, percent) => {
    const distance = n => Math.abs(100 * n - percent * accepted.length);
    return options.reduce((best, n) => distance(n) < distance(best) ? n : best);
  };
  const first = nearest(boundaries.slice(0, -1), 70);
  const second = nearest(boundaries.filter(n => n > first), 85);
  const prior = new Set();
  return {
    rule: 'chronological-whole-games-v1', total: records.length, excluded,
    eligible: accepted.length, timeGroups: boundaries.length + 1,
    train: inventory(accepted.slice(0, first), prior),
    calibration: inventory(accepted.slice(first, second), prior),
    blind: inventory(accepted.slice(second), prior),
  };
}
