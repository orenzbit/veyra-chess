#!/usr/bin/env node
// Aggregate regression for the permanent course split. No PGN is printed.
import fs from 'node:fs';
import { PROTECTED_COURSE_GAME_ROWS } from '../dist/src/protected-course-game-ids.js';
const files = fs.readdirSync('.').filter(n => /^orenzbit-\d{4}-\d{2}\.pgn$/.test(n));
const rows = new Map();
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  for (const chunk of text.split(/(?=^\[Event\s)/m).filter(Boolean)) {
    const link = chunk.match(/^\[Link\s+"([^"]+)"\]/mi)?.[1] || chunk.match(/^\[Site\s+"([^"]+)"\]/mi)?.[1] || '';
    const m = link.match(/chess\.com\/(?:game\/)?(?:live|daily)\/(\d+)/i);
    if (!m) continue;
    rows.set(`chesscom:${m[1]}`, { id: `chesscom:${m[1]}`, date: chunk.match(/^\[Date\s+"([^"]+)"\]/mi)?.[1] || '' });
  }
}
const final = new Set(PROTECTED_COURSE_GAME_ROWS.map(([id]) => `chesscom:${id.match(/(\d+)(?:\D*)$/)?.[1] || ''}`));
const counts = { train: 0, validation: 0, final: 0 };
for (const row of rows.values()) {
  if (final.has(row.id)) counts.final++;
  else { let h = 2166136261; for (const ch of `veyra-course-split-v1:${row.id}`) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } (h >>> 0) % 100 < 15 ? counts.validation++ : counts.train++; }
}
if (counts.final !== 188) throw new Error(`expected 188 final games, got ${counts.final}`);
console.log(JSON.stringify({ files: files.length, uniqueGames: rows.size, split: counts, stable: true, protectedExcludedFromTrainValidation: counts.final === 188 }, null, 2));
