// Assembles coach/dist: copies the board, rules and engine from the repo, then writes the lessons.
// Run: node research/veyra-research-v2/coach/build.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, cpSync, rmSync } from 'node:fs';
import { search as engineSearch, Chess } from '../scripts/lib/engine.mjs';
const HERE = new URL('./', import.meta.url).pathname, V2 = HERE + '../', ROOT = V2 + '../../', D = HERE + 'dist/';
export const NODES = 1000000;
rmSync(D, { recursive: true, force: true }); mkdirSync(D, { recursive: true });
cpSync(ROOT + 'public/vendor/cm-chessboard', D + 'cm-chessboard', { recursive: true, filter: (s) => !/\.md$|extensions/.test(s) });
copyFileSync(ROOT + 'public/vendor/veyra-rules/chess-compat.js', D + 'chess-compat.js');
copyFileSync(ROOT + 'public/vendor/veyra-rules/LICENSE-js-chess-engine.txt', D + 'LICENSE-js-chess-engine.txt');
copyFileSync(ROOT + 'public/vendor/wasm-engine.js', D + 'wasm-engine.js');
copyFileSync(ROOT + 'public/vendor/CHESSY_LICENSE', D + 'CHESSY_LICENSE.txt');
writeFileSync(D + 'engine-wasm.js', `export const WASM_B64 = '${readFileSync(ROOT + 'public/vendor/chessy-ai-fast.wasm').toString('base64')}';\n`);
copyFileSync(V2 + 'scripts/lib/board.mjs', D + 'board.js');
writeFileSync(D + 'detect.js', readFileSync(V2 + 'scripts/lib/detect.mjs', 'utf8').replaceAll('./board.mjs', './board.js'));
for (const f of ['index.html', 'ui.js', 'explain.js']) copyFileSync(HERE + 'web/' + f, D + f);
const { makeExplainer } = await import(D + 'explain.js');
const explain = makeExplainer({ Chess, search: (fen) => engineSearch(fen, NODES) });
const P = JSON.parse(readFileSync(V2 + 'players/tal/positions.json', 'utf8')).filter((p) => p.validation_status === 'ENGINE_DISPUTES' && p.dataset_split === 'train');
const lessons = [];
for (const p of P) {
  const r = await explain(p.fen, p.played_move_uci, 'טל שיחק');
  lessons.push({ id: p.position_id, title: `${p.white} נגד ${p.black}${p.year ? ', ' + p.year : ''}, מסע ${Math.ceil(p.ply / 2)}`, license: p.source_license, ...r });
  console.log(p.position_id, r.verdict, r.explained ? 'explained' : 'board-only', r.material.bad, r.material.good);
}
writeFileSync(HERE + 'lessons.json', JSON.stringify({ engine_nodes: NODES, text: 'template', lessons }, null, 1));
copyFileSync(HERE + 'lessons.json', D + 'lessons.json');
