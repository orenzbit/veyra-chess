// Refutation of the offer detector: is material really given up? Exhaustive 4-ply material search + captures (not an evaluation).
import { readFileSync, writeFileSync } from 'node:fs';
import { fromFen } from './lib/board.mjs';
import { after, balance } from './lib/tactics.mjs';
const OUT = new URL('../', import.meta.url).pathname;
const rows = [0, 1].flatMap((i) => readFileSync(`${OUT}work/confirm-${i}.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))).filter((r) => r.offer_net >= 1 && !r.in_check);
const out = {}; const t = Date.now();
for (const r of rows) { const s = fromFen(r.fen); out[r.game_id + ':' + r.ply] = { before: balance(s, s.turn), forced: after(s, r.played, 4) }; }
writeFileSync(OUT + 'work/material.json', JSON.stringify(out));
console.log(rows.length, 'offers checked in', (Date.now() - t) / 1000, 's', Object.values(out).filter((x) => x.forced <= x.before - 2).length, 'real deficits >=2;', Object.values(out).filter((x) => x.forced >= x.before).length, 'no deficit');
