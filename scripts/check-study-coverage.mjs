// Independent coverage audit for the guided study catalog. Run after `npm run build`.
// The checker uses the compiled catalog plus the source repertoire/practice corpus and
// Veyra's own rules engine; it does not change or reuse existing test fixtures.
import assert from 'node:assert/strict';
import { openings } from '../data/repertoire/index.js';
import { Chess } from '../rules-src/chess-compat.mjs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const buildDir = process.env.STUDY_BUILD_DIR
  ? resolve(process.env.STUDY_BUILD_DIR)
  : fileURLToPath(new URL('../dist/src', import.meta.url));
const [{ practiceLines }, { dragonPractice }, { OPENING_TRAPS, normalizeSan }, { studyCatalog }] = await Promise.all([
  import(pathToFileURL(resolve(buildDir, 'opening-practice-data.js'))),
  import(pathToFileURL(resolve(buildDir, 'study-dragon-practice.js'))),
  import(pathToFileURL(resolve(buildDir, 'opening-traps.js'))),
  import(pathToFileURL(resolve(buildDir, 'study-catalog.js'))),
]);

const failures = [];
const fail = (message) => failures.push(message);
const families = new Map(openings.map((o) => [o.id, o]));
const sourceIds = new Set();
let sourceLines = 0;
for (const op of openings) for (const line of op.lines || []) {
  sourceLines++;
  const key = `${op.id}/${line.id}`;
  if (sourceIds.has(key)) fail(`source duplicate id ${key}`);
  sourceIds.add(key);
}

const practiceByPrefix = new Map(Object.entries(practiceLines));
const dragonByPrefix = new Map(Object.entries(dragonPractice));
const catalog = studyCatalog(openings);
if (!Array.isArray(catalog)) throw new Error('studyCatalog did not return an array');
const familyIds = new Set();
const seenSourceIds = new Set();
const replayCache = new Map();
const canonical = (prefix, san) => {
  const key = `${prefix}\0${san}`;
  if (replayCache.has(key)) return replayCache.get(key);
  const c = new Chess(prefix || undefined);
  let result = null;
  try {
    const move = c.move(san);
    result = { san: move.san, fen: c.fen() };
  } catch {}
  replayCache.set(key, result);
  return result;
};
function replay(line, where) {
  const moves = line.moves;
  if (!Array.isArray(moves) || !moves.length) { fail(`${where}: empty/missing moves`); return; }
  let fen = new Chess().fen();
  let ply = 0;
  const validPrefix = [];
  for (const tuple of moves) {
    const san = Array.isArray(tuple) ? tuple[0] : null;
    if (typeof san !== 'string' || !san.trim()) { fail(`${where} ply ${ply + 1}: malformed SAN tuple`); break; }
    const next = canonical(fen, san);
    if (!next) { fail(`${where} ply ${ply + 1}: illegal SAN ${san}`); break; }
    if (next.san !== san) fail(`${where} ply ${ply + 1}: noncanonical ${san}, engine gives ${next.san}`);
    fen = next.fen; validPrefix.push(san); ply++;
  }
  const playerColor = line.studyColor || (families.get(where.split('/')[0])?.color);
  if (playerColor && validPrefix.filter((_, i) => i % 2 === (playerColor === 'w' ? 0 : 1)).length === 0) {
    fail(`${where}: no accessible move for study side ${playerColor}`);
  }
}

let catalogLines = 0, authored = 0, practice = 0, traps = 0, extra = 0;
const perFamily = [];
for (const op of catalog) {
  if (!families.has(op.id)) fail(`catalog contains unknown family ${op.id}`);
  if (familyIds.has(op.id)) fail(`duplicate catalog family ${op.id}`);
  familyIds.add(op.id);
  const original = families.get(op.id);
  const ids = new Set();
  const sanSet = new Set();
  let originalSeen = 0, extras = 0;
  for (const line of op.lines || []) {
    catalogLines++;
    const where = `${op.id}/${line.id}`;
    if (!line.id || ids.has(line.id)) fail(`${where}: missing or duplicate id`);
    ids.add(line.id);
    const san = (line.moves || []).map((m) => Array.isArray(m) ? m[0] : '').join(' ');
    const originalLine = sourceIds.has(where);
    if (sanSet.has(san) && !originalLine) fail(`${where}: added SAN sequence duplicates an existing family line`);
    if (!sanSet.has(san)) sanSet.add(san);
    if (sourceIds.has(where)) {
      seenSourceIds.add(where); originalSeen++;
      const source = original.lines.find((x) => x.id === line.id);
      if (JSON.stringify(source?.moves) !== JSON.stringify(line.moves)) fail(`${where}: original moves changed`);
    } else {
      extras++; extra++;
      if (!['authored', 'practice', 'trap'].includes(line.studySource)) fail(`${where}: unknown studySource ${line.studySource}`);
      if (!Number.isInteger(line.studyStart) || line.studyStart < 0 || line.studyStart >= (line.moves || []).length) fail(`${where}: invalid studyStart`);
      if (!ids.has(line.studyBase)) fail(`${where}: missing/forward parent ${line.studyBase}`);
      if (line.studySource === 'practice') practice++;
      else if (line.studySource === 'trap') traps++;
      else authored++;
      const parent = (op.lines || []).find((x) => x.id === line.studyBase);
      if (!parent) fail(`${where}: studyBase does not identify a parent line`);
      else {
        const start = line.studyStart;
        const parentSans = parent.moves.map((m) => m[0]);
        const lineSans = line.moves.map((m) => m[0]);
        if (start > parentSans.length || parentSans.slice(0, start).join(' ') !== lineSans.slice(0, start).join(' ')) {
          fail(`${where}: studyStart is not a shared prefix in its parent`);
        }
        if (line.studySource === 'practice') {
          const key = lineSans.slice(0, start).join(' ');
          const extension = practiceByPrefix.get(key) ?? dragonByPrefix.get(key);
          if (!extension) fail(`${where}: practice provenance has no matching practiceLines prefix`);
          else if (lineSans.slice(start).join(' ') !== extension) fail(`${where}: practice continuation differs from source`);
        }
      }
    }
    replay(line, where);
  }
  for (const line of original.lines || []) if (!ids.has(line.id)) fail(`${op.id}/${line.id}: original line missing from catalog`);
  perFamily.push({id:op.id, source:original.lines.length, study:(op.lines||[]).length, extras, missing:(original.lines||[]).filter(l=>!ids.has(l.id)).map(l=>l.id)});
  if (originalSeen !== (original.lines || []).length) fail(`${op.id}: retained ${originalSeen}/${original.lines.length} original ids`);
}
for (const id of families.keys()) if (!familyIds.has(id)) fail(`missing family ${id}`);

// Compare complete source SAN lines, rather than only matching their prefix keys.
const allCatalogSan = new Set(catalog.flatMap(op => (op.lines || []).map(line =>
  line.moves.map(m => normalizeSan(m[0])).join(' '))));
const practiceRoutes = [...practiceByPrefix, ...dragonByPrefix].map(([prefix, tail]) => ({
  prefix, san: `${prefix} ${tail}`.trim().split(/\s+/).map(normalizeSan).join(' '),
}));
const missingPractice = practiceRoutes.filter(route => !allCatalogSan.has(route.san));
const trapRoutes = OPENING_TRAPS.map(trap => ({id:trap.id, san:trap.moves.map(normalizeSan).join(' ')}));
const uniqueTrapRoutes = [...new Map(trapRoutes.map(route => [route.san, route])).values()];
const missingTraps = uniqueTrapRoutes.filter(route => !allCatalogSan.has(route.san));
const duplicatePracticeSourceSan = practiceRoutes.length - new Set(practiceRoutes.map(r => r.san)).size;
const duplicateTrapSourceSan = trapRoutes.length - uniqueTrapRoutes.length;

console.log(JSON.stringify({sourceFamilies:openings.length, sourceLines, practicePrefixes:practiceByPrefix.size,
  dragonPracticePrefixes:dragonByPrefix.size,
  catalogFamilies:catalog.length,catalogLines,extraLines:extra,authored,practice,traps,
  practiceRoutes:practiceRoutes.length,missingPracticeRoutes:missingPractice.length,
  missingPracticeSample:missingPractice.slice(0,20).map(r=>r.prefix),duplicatePracticeSourceSan,
  trapSources:trapRoutes.length,uniqueTrapSans:uniqueTrapRoutes.length,missingTrapSans:missingTraps.length,
  missingTrapSample:missingTraps.map(r=>r.id),duplicateTrapSourceSan,familyCounts:perFamily}, null, 2));
if (missingPractice.length) for (const route of missingPractice) fail(`practice source not present in full SAN catalog: ${route.prefix}`);
if (missingTraps.length) for (const route of missingTraps) fail(`trap SAN absent from catalog: ${route.id}`);
if (failures.length) {
  console.error(`FAIL ${failures.length} study coverage issue(s)`);
  for (const issue of failures.slice(0,100)) console.error(`- ${issue}`);
  if (failures.length > 100) console.error(`... ${failures.length-100} more`);
  process.exitCode = 1;
} else {
  console.log(`PASS study coverage: ${sourceIds.size} original ids retained; ${extra} enriched lines validated`);
}
