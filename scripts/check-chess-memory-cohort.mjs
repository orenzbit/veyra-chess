// Independent reference for check-chess-memory-cohort.sql. Run in a frozen
// archive checkout. Only counts are emitted, never a game or its identifiers.
import { readFileSync, readdirSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { Chess } from '../rules-src/chess-compat.mjs';
import { memoryPhase } from '../netlify/functions/lib/chess-memory-plies.mjs';
import { auditPartitions } from './lib/chess-memory-partitions.mjs';

function expect(value, message) { if (!value) throw new Error(message); }

function bucket(control) {
  if (!/^[0-9]{1,7}(?:\+[0-9]{1,6})?$/.test(control)) return 'other';
  const [base, increment = 0] = control.split('+').map(Number);
  const seconds = base + 40 * increment;
  if (seconds < 180) return 'under_180';
  if (seconds < 600) return '180_to_599';
  if (seconds < 3600) return '600_to_3599';
  return '3600_or_more';
}

function timestamp(date, time) {
  const iso = date.replaceAll('.', '-') + 'T' + time + 'Z';
  const ms = Date.parse(iso);
  expect(Number.isFinite(ms) && new Date(ms).toISOString() === iso.replace('Z', '.000Z'), 'invalid_date');
  return ms;
}

function inventory(profile) {
  expect(typeof profile === 'string' && /^[a-z0-9][a-z0-9_.-]{0,39}$/i.test(profile), 'profile_required');
  const prefix = profile.toLowerCase() + '-';
  const headers = new Map(), byBand = new Map();
  const partitionRows = process.env.VALIDATE_MEMORY_PARTITIONS === '1' ? [] : null;
  let occurrences = 0;
  for (const file of readdirSync('.', { withFileTypes: true })) {
    if (!file.isFile() || !file.name.toLowerCase().startsWith(prefix) ||
        !/^\d{4}-(?:0[1-9]|1[0-2])(?: \(\d+\))?\.pgn$/i.test(file.name.slice(prefix.length))) continue;
    const text = new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file.name));
    for (const chunk of text.split(/(?=^\[Event\s)/m)) {
      const pgn = chunk.trim();
      if (!pgn) continue;
      const h = Object.fromEntries([...pgn.matchAll(/^\[(\w+) "([^"]*)"\]\s*$/gm)].map(m => [m[1], m[2]]));
      expect(h.Link && /^https:\/\/www\.chess\.com\//i.test(h.Link), 'missing_source');
      occurrences++;
      const previous = headers.get(h.Link);
      if (previous) { expect(previous.pgn === pgn, 'conflicting_export'); continue; }
      headers.set(h.Link, { pgn, h });
    }
  }
  expect(headers.size > 0, 'no_export_files');
  for (const { pgn, h } of headers.values()) {
    const white = h.White?.toLowerCase() === profile.toLowerCase();
    const black = h.Black?.toLowerCase() === profile.toLowerCase();
    expect(white !== black, 'owner_unresolved');
    expect(['UTC', 'GMT'].includes(h.Timezone), 'unconfirmed_timezone');
    const started = timestamp(h.UTCDate, h.UTCTime);
    const ended = timestamp(h.EndDate, h.EndTime);
    expect(ended >= started, 'finish_precedes_start');
    let moves = [];
    if ((h.Variant || 'Standard').toLowerCase() === 'standard') {
      try {
        const replay = new Chess(h.SetUp === '1' ? h.FEN : undefined);
        replay.loadPgn(pgn);
        moves = replay.history({ verbose: true });
      } catch { /* Invalid records count toward the archive only. */ }
    }
    const own = moves.filter(m => m.color === (white ? 'w' : 'b'));
    const decisions = own.length;
    if (partitionRows) partitionRows.push({
      id: h.Link, start: started, end: ended, verified: moves.length > 0, botPractice: false,
      timeClass: null, positions: own.map(m => ({ fenBefore: m.before, phase: memoryPhase(m.before) })),
    });
    for (const key of ['all', bucket(h.TimeControl)]) {
      if (!byBand.has(key)) byBand.set(key, {
        nominal_band: key, games: 0, eligible_games: 0, practice_games: 0, official_class_known: 0,
        start_mismatch: 0, finish_mismatch: 0, crosses_midnight: 0, days: new Set(), plies: 0, eligible_owner_plies: 0,
      });
      const group = byBand.get(key);
      group.games++;
      group.plies += moves.length;
      if (!decisions) continue;
      group.eligible_games++;
      group.eligible_owner_plies += decisions;
      group.days.add(h.UTCDate);
      if (h.UTCDate !== h.EndDate) group.crosses_midnight++;
    }
  }
  return { occurrences, inventory: [...byBand.values()].map(({ days, ...row }) => ({ ...row, start_days: days.size })),
    ...(partitionRows ? { partitions: auditPartitions(partitionRows) } : {}) };
}

try {
  const report = inventory(process.env.VALIDATE_OWNER_NAME);
  if (process.argv[2]) {
    const expected = JSON.parse(readFileSync(process.argv[2], 'utf8'));
    const sort = rows => [...rows].sort((a, b) => a.nominal_band.localeCompare(b.nominal_band));
    expect(isDeepStrictEqual(sort(report.inventory), sort(expected)), 'sql_inventory_mismatch');
  }
  console.log(JSON.stringify(report));
} catch (error) {
  const allowed = ['profile_required', 'no_export_files', 'missing_source', 'owner_unresolved', 'unconfirmed_timezone',
    'invalid_date', 'finish_precedes_start', 'conflicting_export', 'sql_inventory_mismatch'];
  console.error('Cohort check stopped', allowed.includes(error?.message) ? error.message : 'unexpected_error');
  process.exitCode = 1;
}
