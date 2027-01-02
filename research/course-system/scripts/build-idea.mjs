// Builds the lesson page. Lessons made from the owner's games stay in work/ and dist/, both ignored by git.
// Run: node research/course-system/scripts/build-idea.mjs <number of lessons>
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, cpSync, existsSync, readdirSync } from 'node:fs';
const S = new URL('./', import.meta.url).pathname, CS = S + '../', ROOT = CS + '../../', V2 = ROOT + 'research/veyra-research-v2/', D = CS + 'dist/', W = CS + 'work/';
mkdirSync(D, { recursive: true });
cpSync(ROOT + 'public/vendor/cm-chessboard', D + 'cm-chessboard', { recursive: true, filter: (s) => !/\.md$|extensions/.test(s) });
copyFileSync(ROOT + 'public/vendor/veyra-rules/chess-compat.js', D + 'chess-compat.js');
copyFileSync(ROOT + 'public/vendor/veyra-rules/LICENSE-js-chess-engine.txt', D + 'LICENSE-js-chess-engine.txt');
copyFileSync(ROOT + 'public/vendor/wasm-engine.js', D + 'wasm-engine.js');
copyFileSync(ROOT + 'public/vendor/CHESSY_LICENSE', D + 'CHESSY_LICENSE.txt');
writeFileSync(D + 'engine-wasm.js', `export const WASM_B64 = '${readFileSync(ROOT + 'public/vendor/chessy-ai-fast.wasm').toString('base64')}';\n`);
copyFileSync(V2 + 'scripts/lib/board.mjs', D + 'board.js');
writeFileSync(D + 'detect.js', readFileSync(V2 + 'scripts/lib/detect.mjs', 'utf8').replaceAll('./board.mjs', './board.js'));
for (const f of ['pgn.js', 'net.js', 'idea-core.js', 'idea-ui.js', 'idea.html']) if (existsSync(CS + 'web/' + f)) copyFileSync(CS + 'web/' + f, D + f);

const want = Number(process.argv[2] ?? 40);
const { Chess, search } = await import(V2 + 'scripts/lib/engine.mjs');
const { parsePgn, replay } = await import(D + 'pgn.js');
const { makeIdeas } = await import(D + 'idea-core.js');
const { loadNet } = await import(D + 'net.js');
const net = await loadNet(readFileSync(W + 'talnet.wasm'), readFileSync(W + 'tal.bin'));
const ideas = makeIdeas({ Chess, net, search });

// Newest games first. Blitz and rapid alike; only the owner's own moves become lessons.
const files = readdirSync(ROOT).filter((f) => /^orenzbit-\d{4}-\d\d\.pgn$/.test(f)).sort().reverse();
const lessons = [], seen = new Set(); let games = 0;
outer: for (const f of files) {
  for (const game of parsePgn(readFileSync(ROOT + f, 'utf8')).reverse()) {
    const side = /^orenzbit$/i.test(game.headers.White) ? 'w' : /^orenzbit$/i.test(game.headers.Black) ? 'b' : null;
    if (!side) continue;
    const { plies, error } = replay(game, Chess); if (error) continue;
    games++;
    const title = `מול ${side === 'w' ? game.headers.Black : game.headers.White}, ${game.headers.Date}`;
    for (const l of await ideas.fromGame(plies, side, seen)) lessons.push({ ...l, title });
    writeFileSync(W + 'idea-lessons.json', JSON.stringify({ games, lessons }));
    if (games % 5 === 0) console.log('games', games, 'lessons', lessons.length);
    if (lessons.length >= want) break outer;
  }
}
writeFileSync(W + 'idea-lessons.json', JSON.stringify({ games, lessons }));
console.log('done: games', games, 'lessons', lessons.length);
await import('./bundle-idea.mjs');
