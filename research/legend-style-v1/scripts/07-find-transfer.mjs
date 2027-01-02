// Finds transfer-test candidates in Tal TRAINING games only: Tal offered a piece and it is the unique way to a forced result.
import { readFileSync, writeFileSync } from 'node:fs';
import { OUT, Chess } from './common.mjs';
import { fromFen, toFen, make, see, legal, VAL } from './board.mjs';
import { uci, parseUci, balance, mateIn, after } from './tactics.mjs';
const L = JSON.parse(readFileSync(OUT + 'work/ledger.json')).filter((r) => r.player === 'tal' && r.status === 'train' && r.start_position === 'standard');
const parsed = JSON.parse(readFileSync(OUT + 'work/tal.parsed.json'));
const found = [], t0 = Date.now();
for (const r of L) {
  if (Date.now() - t0 > 420000 || found.length >= 6) break;
  if (r.index === 362) continue;
  const g = parsed[r.index]; if ((r.color === 'w' ? '1-0' : '0-1') !== g.result) continue;
  let s = fromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  for (const [ply, u] of g.uci.entries()) {
    const m = parseUci(s, u); if (!m) break;
    const next = make(s, m);
    if (s.turn === r.color && ply >= 24 && VAL[m.piece] >= 3 && m.piece !== 'k' && m.piece !== 'q') {
      const risk = Math.max(0, ...legal(next).filter((x) => x.cap).map((x) => see(next, x.to))) - (m.cap ? VAL[m.cap] : 0);
      if (risk >= 2 && !mateIn(s, 1)) {
        const base = balance(s, r.color), v = after(s, u, 4);
        if (v - base >= 2 && v < 900 && legal(s).every((x) => uci(x) === u || after(s, uci(x), 4) < base + 2)) found.push({ index: r.index, ply, move: u, fen: toFen(s), white: r.white, black: r.black, event: r.event, date: r.date, color: r.color, game_id: r.game_id, type: 'unique_material_gain_within_4_plies', base, value: v, continuation: g.uci.slice(ply, ply + 6) });
      }
    }
    s = next;
  }
}
writeFileSync(OUT + 'work/transfer-candidates.json', JSON.stringify(found, null, 1));
console.log(JSON.stringify(found, null, 1), (Date.now() - t0) / 1000);
