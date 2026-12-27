// FENs (4 fields) that teaching material must never contain: v1 held-out Tal games (ply>=12) and v1 blind-review positions.
import { readFileSync } from 'node:fs';
import { Chess } from './engine.mjs';
const V1 = new URL('../../../legend-style-v1/', import.meta.url).pathname;
export const key = (f) => f.split(' ').slice(0, 4).join(' ');
export const held = new Set();
const v1 = JSON.parse(readFileSync(V1 + 'work/tal.parsed.json', 'utf8'));
for (const line of readFileSync(V1 + 'game-ledger.csv', 'utf8').split('\n')) {
  if (!line.startsWith('tal,Tal.pgn,') || !line.includes(',holdout,')) continue;
  const r = v1[Number(line.split(',')[2])]; if (!r?.ok) continue;
  const c = new Chess(r.startFen);
  for (const [n, u] of r.uci.entries()) { if (n >= 11) held.add(key(c.fen())); c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); }
}
for (const l of readFileSync(V1 + 'blind-review/positions.jsonl', 'utf8').split('\n').filter(Boolean)) { const p = JSON.parse(l); if (p.player === 'tal') held.add(key(p.fen)); }
