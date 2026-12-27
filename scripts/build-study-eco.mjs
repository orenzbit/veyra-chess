// Build legal SAN from lichess-org/chess-openings, CC0-1.0, commit 48a8c0e733facfdc9a3723fe882e51ec28014074.
// Input TSVs are supplied by the user; this script performs no network access.
import fs from 'node:fs';
import path from 'node:path';
import { applySan, newPosition, stripMoveNumbers } from './lib/san.mjs';
const inputs = process.argv.slice(2);
if (inputs.length!==5) throw new Error('Usage: node scripts/build-study-eco.mjs <a.tsv> <b.tsv> <c.tsv> <d.tsv> <e.tsv>');
const rows = [];
for (const file of inputs) {
  const lines = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/);
  for (const raw of lines.slice(1)) {
    const [eco, name, pgn] = raw.split('\t');
    if (!eco || !name || !pgn) throw Error('Invalid ECO row in '+file);
    const san = stripMoveNumbers(pgn).split(/\s+/).filter(Boolean);
    let pos = newPosition();
    for (const move of san) pos = applySan(pos, move).next;
    rows.push({ eco, name, moves: san });
  }
}
rows.sort((a, b) => a.eco.localeCompare(b.eco) || a.name.localeCompare(b.name) || a.moves.join(' ').localeCompare(b.moves.join(' ')));
const output = path.resolve('public/data/study-eco.json');
fs.writeFileSync(output, JSON.stringify(rows));
console.log(`Wrote ${rows.length} legal ECO lines to ${output}`);
