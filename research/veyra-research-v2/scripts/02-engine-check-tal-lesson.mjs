// Runs Veyra's own Chessy engine (MIT) on the v1 Tal lesson decisions. Scores are centipawns for WHITE.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const ROOT = new URL('../../../', import.meta.url).pathname, OUT = new URL('../', import.meta.url).pathname;
const { loadEngine } = await import(ROOT + 'netlify/functions/lib/engine-node.mjs');
const { Chess } = await import(ROOT + 'public/vendor/veyra-rules/chess-compat.js');
const engine = await loadEngine({ candidates: [ROOT + 'public/vendor/chessy-ai-fast.wasm'] });
const P0 = '2r3k1/pp4bp/3p2p1/3Ppb1n/1qr5/2N1B1PP/PP2QPBK/R1R5 b - - 1 21';
const play = (line) => { const c = new Chess(P0); for (const u of line) if (!c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] })) throw new Error('illegal ' + u); return c.fen(); };
const BUDGETS = [{ maxDepth: 30, nodeLimit: 500000 }, { maxDepth: 30, nodeLimit: 4000000 }];
const G = ['h5f4', 'g3f4', 'e5f4', 'e3d2', 'b4b2', 'a1b1', 'f4f3'];
const POINTS = [
  { id: 'd1', line: [], played: 'h5f4', also: ['h5f6'] },
  { id: 'r22', line: G.slice(0, 1), played: 'g3f4', also: ['e2d2', 'e3f4'] },
  { id: 'r23', line: G.slice(0, 3), played: 'e3d2', also: ['a2a3', 'e3a7'] },
  { id: 'd2', line: G.slice(0, 4), played: 'b4b2', also: ['g7e5', 'f4f3'] },
  { id: 'd3', line: G.slice(0, 6), played: 'f4f3', also: ['f5b1'] },
  { id: 'r25', line: G, played: 'b1b2', also: ['g2f3'] },
];
const out = [];
for (const p of POINTS) {
  const fen = play(p.line), row = { id: p.id, fen, runs: [] };
  for (const budget of BUDGETS) {
    const best = engine.search(fen, budget);
    const moves = {};
    for (const u of new Set([p.played, ...p.also, best.uci])) { const r = engine.search(play([...p.line, u]), budget); moves[u] = { score_white_cp: r.score, depth: r.depth }; }
    row.runs.push({ node_limit: budget.nodeLimit, best: best.uci, best_score_white_cp: best.score, best_depth: best.depth, moves });
    console.log(p.id, budget.nodeLimit, 'best', best.uci, best.score, 'd' + best.depth, Object.entries(moves).map(([u, m]) => u + ':' + m.score_white_cp).join(' '));
  }
  out.push(row);
}
mkdirSync(OUT + 'validation', { recursive: true });
writeFileSync(OUT + 'validation/engine-tal-lesson.json', JSON.stringify({ engine: 'chessy-ai-fast.wasm (MIT)', strength: 'not measured', score_pov: 'white', points: out }, null, 1));
console.log('searches', engine.searches, 'ms', engine.searchMs);
