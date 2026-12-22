// Original synthetic games from players with KNOWN hidden weights. Software evidence only,
// never evidence about any real person. 'synth-null' has no preference: the negative control.
// Usage: node scripts/legends-style/generate.mjs <playerIndex> <games>
import { writeFile, mkdir } from 'node:fs/promises';
import { Chess, rng, uciOf, sha256, DEFAULT_POSITION } from './core.mjs';
import { FEATURES, example, probabilities, phaseOf } from './style.mjs';

export const SEED = 20261222;
const w = (o) => FEATURES.map((f) => o[f] || 0);
export const SYNTHETIC = [
  { id: 'synth-attack', weights: w({ check: 2, kingPressure: 3, advance: 1.5, retreat: -1 }) },
  { id: 'synth-quiet', weights: w({ mobility: 1.5, centre: 1.5, capture: -1.5, castle: 2 }) },
  { id: 'synth-trade', weights: w({ capture: 2, queenTrade: 3, pawnMove: 1, kingPressure: -1.5 }) },
  { id: 'synth-null', weights: w({}) },
];

const sample = (p, r) => { let x = r(); for (let i = 0; i < p.length; i++) { x -= p[i]; if (x < 0) return i; } return p.length - 1; };

if (import.meta.url === `file://${process.argv[1]}`) {
  const index = Number(process.argv[2]), games = Number(process.argv[3] || 24);
  const player = SYNTHETIC[index];
  const out = [];
  for (let g = 0; g < games; g++) {
    const r = rng(SEED + index * 1000 + g);
    const c = new Chess(DEFAULT_POSITION);
    const color = g % 2 ? 'b' : 'w';
    const uci = [], examples = [];
    for (let ply = 0; ply < 50 && !c.isCheckmate() && !c.isDraw(); ply++) {
      const legal = c.moves({ verbose: true });
      let pick;
      if (ply < 8) pick = uciOf(legal[Math.floor(r() * legal.length)]);
      else {
        const fen = c.fen();
        const e = example(c, null, { ply, color: c.turn(), fen, phase: phaseOf(ply, fen) }, { depth: 1 });
        const weights = c.turn() === color ? player.weights : null;
        pick = e.candidates[sample(probabilities(weights, e.candidates), r)].uci;
        if (c.turn() === color) examples.push({ ...e, chosen: pick });
      }
      uci.push(pick);
      c.move({ from: pick.slice(0, 2), to: pick.slice(2, 4), promotion: pick[4] });
    }
    out.push({ id: sha256(uci.join(' ')), player: player.id, color, uci, examples });
  }
  await mkdir('work/legends-style', { recursive: true });
  await writeFile(`work/legends-style/${player.id}.games.json`, JSON.stringify(out));
  console.log(player.id, out.length, out.reduce((n, g) => n + g.examples.length, 0));
}
