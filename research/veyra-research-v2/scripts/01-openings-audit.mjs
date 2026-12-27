// Re-verifies the opening counts and traces every openings.json record to the file(s) that contain its move sequence.
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
const ROOT = new URL('../../../', import.meta.url).pathname, OUT = new URL('../', import.meta.url).pathname;
const { Chess } = await import(ROOT + 'public/vendor/veyra-rules/chess-compat.js');
const J = (f) => JSON.parse(readFileSync(ROOT + f, 'utf8'));
const book = J('public/data/openings.json'), rep = J('public/data/repertoire.json'), ex = J('data-src/opening-explanations/pilot.json').entries;
const toUci = (sans) => { const c = new Chess(); return sans.map((s) => { const m = c.move(s); if (!m) throw new Error('illegal ' + s); return m.from + m.to + (m.promotion || ''); }).join(' '); };
const batch = new Map();
for (const f of readdirSync(ROOT + 'data-src/openings-batches').filter((f) => f.endsWith('.txt'))) {
  for (const line of readFileSync(ROOT + 'data-src/openings-batches/' + f, 'utf8').split('\n')) {
    if (!line.includes('|') || line.startsWith('#')) continue;
    const [name, moves] = line.split('|').map((x) => x.trim()); if (!moves || !/^([a-hNBRQKO])/.test(moves)) continue;
    try { const u = toUci(moves.replace(/\d+\.+\s*/g, '').split(/\s+/)); (batch.get(u) || batch.set(u, []).get(u)).push({ file: f, name }); } catch { /* alias or note line */ }
  }
}
const lines = []; for (const m of rep) for (const l of m.lines) lines.push({ module: m.id, id: l.id, uci: toUci(l.moves.map((x) => x[0])) });
const families = new Set(book.map((x) => x.family)), famById = Object.fromEntries(book.map((x) => [x.id, x.family]));
const explained = new Set(Object.keys(ex).map((i) => famById[i]).filter(Boolean));
const ROOTSEQ = 'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6';
const naj = book.filter((x) => x.uci === ROOTSEQ || x.uci.startsWith(ROOTSEQ + ' '));
const cont = naj.filter((x) => x.uci !== ROOTSEQ);
const leaves = cont.filter((a) => !cont.some((b) => b.uci.startsWith(a.uci + ' ')));
const tagged = book.filter((x) => batch.has(x.uci));
// Origin check: does the sequence also exist in an MIT-claimed source file, independently of the batch files?
const mit = new Set();
for (const line of readFileSync(ROOT + 'data-src/veyra-openings.txt', 'utf8').split('\n')) {
  if (!line.includes('|') || line.startsWith('#')) continue; const moves = line.split('|')[1]?.trim();
  try { mit.add(toUci(moves.replace(/\d+\.+\s*/g, '').split(/\s+/))); } catch { /* note line */ }
}
let daxFiles = 0;
for (const f of readdirSync(ROOT + 'data-src/daxaur').filter((f) => f.endsWith('.js'))) {
  const mod = await import(ROOT + 'data-src/daxaur/' + f); const t = Object.values(mod).find((v) => v?.lines); if (!t) continue; daxFiles++;
  for (const l of t.lines) mit.add(toUci(l.moves.map((x) => x[0])));
}
const onlyBatch = book.filter((x) => batch.has(x.uci) && !mit.has(x.uci));
const counts = { repertoire_lines: lines.length, unique_sequences: new Set(lines.map((l) => l.uci)).size, book_records: book.length, families: families.size,
  explanation_entries: Object.keys(ex).length, explanation_entries_unmatched: Object.keys(ex).filter((i) => !famById[i]), families_with_explanation: explained.size, families_without: families.size - explained.size,
  najdorf_records: naj.length, najdorf_continuations: cont.length, najdorf_sixth_moves: new Set(cont.map((x) => x.uci.split(' ')[10])).size, najdorf_leaves: leaves.length, najdorf_max_ply: Math.max(...naj.map((x) => x.ply)) };
const license = { records_matching_batch_files: tagged.length, of_them_tagged_by_source: tagged.reduce((o, x) => (o[x.source] = (o[x.source] || 0) + 1, o), {}),
  batch_unique_sequences: batch.size, mit_source_sequences: mit.size, daxaur_files_parsed: daxFiles,
  records_found_only_in_batch: onlyBatch.length, only_batch_by_tag: onlyBatch.reduce((o, x) => (o[x.source] = (o[x.source] || 0) + 1, o), {}),
  najdorf_only_batch: onlyBatch.filter((x) => naj.includes(x)).map((x) => x.id), najdorf_in_mit_source: naj.filter((x) => mit.has(x.uci)).length, najdorf_from_batch: naj.filter((x) => batch.has(x.uci)).map((x) => ({ id: x.id, name: x.name, source_tag: x.source, batch: batch.get(x.uci)[0].file, uci: x.uci })) };
mkdirSync(OUT + 'validation', { recursive: true });
writeFileSync(OUT + 'validation/openings-audit.json', JSON.stringify({ counts, license }, null, 1));
console.log(JSON.stringify(counts)); console.log(JSON.stringify({ ...license, najdorf_from_batch: license.najdorf_from_batch.length, najdorf_only_batch: license.najdorf_only_batch.length }));
