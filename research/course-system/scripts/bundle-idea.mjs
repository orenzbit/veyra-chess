// Packs the page, the network, the engine and the lessons into one file that opens without a server.
import { readFileSync, writeFileSync, copyFileSync, existsSync } from 'node:fs';
const CS = new URL('../', import.meta.url).pathname, D = CS + 'dist/', W = CS + 'work/';
const esbuild = await import(process.env.ESBUILD ?? '/opt/npm-tools/node_modules/esbuild/lib/main.js');
for (const f of ['net.js', 'idea-core.js', 'idea-ui.js', 'idea.html']) if (existsSync(CS + 'web/' + f)) copyFileSync(CS + 'web/' + f, D + f);
const read = (f) => readFileSync(D + f, 'utf8');
const inline = (code) => code.replaceAll('</script', '<\\/script');
const { outputFiles } = await esbuild.build({ entryPoints: [D + 'idea-ui.js'], bundle: true, format: 'esm', write: false, legalComments: 'inline', charset: 'utf8' });
const licenses = ['cm-chessboard/LICENSE', 'CHESSY_LICENSE.txt', 'LICENSE-js-chess-engine.txt'].map((f) => `${f}\n${read(f)}`).join('\n').replaceAll('--', '- -');
let html = read('idea.html');
const put = (from, to) => { if (!html.includes(from)) throw new Error('missing ' + from); html = html.replace(from, () => to); };
put('<link rel="stylesheet" href="./cm-chessboard/chessboard.css">', `<style>${read('cm-chessboard/chessboard.css')}</style>`);
put('<main>', `<!--\n${licenses}\n-->\n<div id="cm-chessboard-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${read('cm-chessboard/pieces/standard.svg').replace(/<\?xml[^>]*>/, '')}</div>\n<main>`);
const b64 = (f) => readFileSync(W + f).toString('base64');
const data = JSON.stringify(JSON.parse(readFileSync(W + 'idea-lessons.json', 'utf8'))).replaceAll('<', '\\u003c');
put('<script src="./wasm-engine.js"></script>', `<script>${inline(read('wasm-engine.js'))}</script>\n<script>window.NET_WASM='${b64('talnet.wasm')}';window.NET_BIN='${b64('tal.bin')}';window.IDEA_DATA=${data}</script>`);
put('<script type="module" src="./idea-ui.js"></script>', `<script type="module">${inline(outputFiles[0].text)}</script>`);
writeFileSync(D + 'idea-tal.html', html);
console.log('idea-tal.html', Buffer.byteLength(html), 'bytes');
