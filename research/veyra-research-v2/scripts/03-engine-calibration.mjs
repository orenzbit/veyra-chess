// How far can Chessy be trusted here? Test it on positions whose answer is proven by exhaustive search.
import { readFileSync, writeFileSync } from 'node:fs';
const ROOT = new URL('../../../', import.meta.url).pathname, OUT = new URL('../', import.meta.url).pathname, V1 = ROOT + 'research/legend-style-v1/';
const { loadEngine } = await import(ROOT + 'netlify/functions/lib/engine-node.mjs');
const { fromFen, toFen, make, legal, inCheck } = await import(V1 + 'scripts/board.mjs');
const { uci, mateMoves } = await import(V1 + 'scripts/tactics.mjs');
const engine = await loadEngine({ candidates: [ROOT + 'public/vendor/chessy-ai-fast.wasm'] });
const budget = { maxDepth: 30, nodeLimit: 500000 };
const test = JSON.parse(readFileSync(V1 + 'lessons/tal.test.json')).items, ans = JSON.parse(readFileSync(V1 + 'lessons/tal.answers.json')).items;
const cases = test.map((t, i) => ({ id: 'material-' + t.id, fen: t.fen, accept: [ans[i].uci] }));
cases.push({ id: 'kpk-opposition', fen: '2k5/8/2K5/2P5/8/8/8/8 w - - 0 1', accept: ['c6b6', 'c6d6'] });
// Mates in 2: positions generated deterministically from random legal play, verified by exhaustive search.
let seed = 7; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
for (let g = 0; cases.length < 23 && g < 4000; g++) {
  let s = fromFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
  for (let ply = 0; ply < 80; ply++) {
    const ms = legal(s); if (!ms.length) break;
    if (ply > 20 && !inCheck(s) && !mateMoves(s, 1).length) { const m2 = mateMoves(s, 2); if (m2.length === 1) { cases.push({ id: 'mate2-' + cases.length, fen: toFen(s), accept: m2 }); break; } }
    const caps = ms.filter((m) => m.cap); s = make(s, caps.length && rnd(2) ? caps[rnd(caps.length)] : ms[rnd(ms.length)]);
  }
}
const results = cases.map((c) => { const r = engine.search(c.fen, budget); return { ...c, engine: r.uci, score_white_cp: r.score, depth: r.depth, ok: c.accept.includes(r.uci) }; });
const sum = (p) => { const l = results.filter((r) => r.id.startsWith(p)); return `${l.filter((r) => r.ok).length}/${l.length}`; };
const out = { budget, mate_in_2: sum('mate2'), material_wins: sum('material'), endgame: sum('kpk'), limitation: 'Short tactics only. Says nothing about positional judgement or long-term compensation.', results };
writeFileSync(OUT + 'validation/engine-calibration.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify({ ...out, results: results.filter((r) => !r.ok) }));
