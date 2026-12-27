import {ecoNames} from './study-family-names.js';
/** Merge the CC0 ECO index into the guided study catalog without replacing authored IDs. */
type Row = { eco: string; name: string; moves: string[] };
const norm = (s: string) => String(s || '').toLowerCase().replace(/defence/g,'defense').replace(/'s\b/g,'').replace(/^caro-kann defense$/,'caro-kann').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const slug = (s: string) => norm(s).replace(/\s+/g, '-');
const uniq = (a: string[]) => [...new Set(a.filter(Boolean))];
const lineSan = (l: any) => (l.moves || []).map((m: string[]) => m?.[0] || '').filter(Boolean);
const idFor = (san: string[]) => `eco-${encodeURIComponent(san.join(' ')).replace(/%/g, '_')}`;

export function studyEco(base: any[], rows: Row[]): any[] {
  const catalog = (Array.isArray(base) ? base : []).map((o) => ({ ...o, lines: (o.lines || []).map((l: any) => ({ ...l })) }));
  const byExact = new Map<string, { op: any; line: any }>();
  const byName = new Map<string, any>();
  for (const op of catalog) {
    byName.set(norm(op.name || op.id), op);
    for (const line of op.lines) {
      const key = lineSan(line).join(' ');
      if (key && !byExact.has(key)) byExact.set(key, { op, line });
    }
  }
  const fams = new Map<string, any>();
  for (const row of (Array.isArray(rows) ? rows : [])) {
    const san = Array.isArray(row.moves) ? row.moves.filter((m) => typeof m === 'string' && m) : [];
    if (!row.eco || !row.name || !san.length) continue;
    const key = san.join(' '), title = familyTitle(row.name), fkey = norm(title.split(', with ')[0]);
    let op = byName.get(fkey) || fams.get(fkey);
    if (!op) {
      op = fams.get(fkey) || { id: `eco-family-${slug(title)}`, name: title, studyNameHe: ecoNames[title], color: /\bdefen[cs]e\b/i.test(title) ? 'b' : 'w', lines: [] };
      if (!fams.has(fkey)) fams.set(fkey, op);
    }
    const found = byExact.get(key);
    if (found) {
      const aliases = uniq([...(found.line.studyAliases || []), row.name, ecoNames[title], row.eco]);
      found.line.studyAliases = aliases;
      found.line.eco = found.line.eco || row.eco;
      continue;
    }
    // Family-level exact duplicates are indexed globally above; otherwise append a new playable unit.
    const line = { id: idFor(san), name: row.name, eco: row.eco, moves: san.map((m) => [m]), studySource: 'eco', studyColor: san.length === 1 ? 'w' : (op.color === 'b' || /\bdefen[cs]e\b/i.test(op.name || title) ? 'b' : 'w'), studyAliases: uniq([row.name, ecoNames[title], row.eco]) };
    op.lines.push(line); byExact.set(key, { op, line });
  }
  return [...catalog, ...[...fams.values()].filter((o) => o.lines.length)];
}
function familyTitle(name: string): string { return name.split(':')[0].trim() || name.trim(); }
