// Packs dist/ into one file, coach.html, that opens without a server.
// Run after build.mjs:  ESBUILD=/path/to/esbuild/lib/main.js node bundle.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const esbuild = await import(process.env.ESBUILD ?? 'esbuild');
const D = new URL('./dist/', import.meta.url).pathname;
const read = (f) => readFileSync(D + f, 'utf8');
const inline = (code) => code.replaceAll('</script', '<\\/script');
const { outputFiles } = await esbuild.build({ entryPoints: [D + 'ui.js'], bundle: true, format: 'esm', write: false, legalComments: 'inline', charset: 'utf8' });
const licenses = ['cm-chessboard/LICENSE', 'CHESSY_LICENSE.txt', 'LICENSE-js-chess-engine.txt'].map((f) => `${f}\n${read(f)}`).join('\n').replaceAll('--', '- -');
let html = read('index.html');
const put = (from, to) => { if (!html.includes(from)) throw new Error('missing ' + from); html = html.replace(from, () => to); };
put('<link rel="stylesheet" href="./cm-chessboard/chessboard.css">', `<style>${read('cm-chessboard/chessboard.css')}</style>`);
// cm-chessboard skips loading the sprite when this element already exists.
put('<main>', `<!--\n${licenses}\n-->\n<div id="cm-chessboard-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${read('cm-chessboard/pieces/standard.svg').replace(/<\?xml[^>]*>/, '')}</div>\n<main>`);
put('<script src="./wasm-engine.js"></script>', `<script>${inline(read('wasm-engine.js'))}</script>\n<script>window.LESSONS=${read('lessons.json').replaceAll('<', '\\u003c')}</script>`);
put('<script type="module" src="./ui.js"></script>', `<script type="module">${inline(outputFiles[0].text)}</script>`);
writeFileSync(D + 'coach.html', html);
console.log('coach.html', Buffer.byteLength(html), 'bytes');
