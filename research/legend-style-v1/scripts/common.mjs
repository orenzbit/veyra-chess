import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
export const ROOT = new URL('../../../', import.meta.url).pathname;
export const OUT = new URL('../', import.meta.url).pathname;
export const { parseGame, identity } = await import(ROOT + 'scripts/legends-style/pgn.mjs');
export const { PLAYERS } = await import(ROOT + 'scripts/legends-style/players.mjs');
export const { Chess } = await import(ROOT + 'public/vendor/veyra-rules/chess-compat.js');
export const sha = (d) => createHash('sha256').update(d).digest('hex');
// Same record split as scripts/build-historical-legend-bots.mjs, so chunkIndex % 10 reproduces the existing holdout.
export const chunksOf = (file) => readFileSync(ROOT + file, 'utf8').split(/(?=^\[Event\s+")/m).filter((c) => /^\[Event\s+"/m.test(c));
// Production identity + venue filters, lifted verbatim from the build script (not re-implemented).
const src = readFileSync(ROOT + 'scripts/build-historical-legend-bots.mjs', 'utf8');
const grab = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
export const prod = new Function(
  grab('const normalize =', 'const uniq =') + grab('const FAST_VENUE', 'const sources =') +
  grab('const sources = [', 'const cliOnlyBotId') + grab('function matchesPlayerName', 'function parseHeaders') +
  'return { sources, matchesPlayerName, classifyGame };')();
export const csv = (rows, cols) => [cols.join(','), ...rows.map((r) => cols.map((c) => {
  const v = String(r[c] ?? ''); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','))].join('\n') + '\n';
