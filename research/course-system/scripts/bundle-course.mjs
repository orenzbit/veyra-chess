// Packs the course page, the site's look and the courses into one file that opens without a server.
//   node scripts/bundle-course.mjs        (after build-course.mjs assemble)  ->  dist/course-tal.html
import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { REASONS } from './reasons.mjs';
const CS = new URL('../', import.meta.url).pathname, ROOT = new URL('../../../', import.meta.url).pathname, D = CS + 'dist/';
const esbuild = await import(process.env.ESBUILD ?? '/opt/npm-tools/node_modules/esbuild/lib/main.js');
copyFileSync(CS + 'web/course-ui.js', D + 'course-ui.js');
copyFileSync(ROOT + 'src/move-class-style.ts', D + 'move-class-style.ts');
copyFileSync(CS + 'web/board-controller.ts', D + 'board-controller.ts');
const read = (f) => readFileSync(f, 'utf8');
const { outputFiles } = await esbuild.build({ entryPoints: [D + 'course-ui.js'], bundle: true, format: 'esm', write: false, legalComments: 'inline', charset: 'utf8', treeShaking: true });
const licenses = ['cm-chessboard/LICENSE', 'LICENSE-js-chess-engine.txt'].map((f) => `${f}\n${read(D + f)}`).join('\n').replaceAll('--', '- -');
const site = read(ROOT + 'public/styles.css').replace(/@import url\("\.\/([\w-]+\.css)"\);/g, (_, f) => read(ROOT + 'public/' + f));
if (site.includes('@import')) throw new Error('an @import was left in the site styles');
const data = JSON.stringify({ courses: JSON.parse(read(CS + 'work/course-data.json')), reasons: Object.fromEntries(REASONS) }).replaceAll('<', '\\u003c');
let html = read(CS + 'web/course.html');
const put = (from, to) => { if (!html.includes(from)) throw new Error('missing ' + from); html = html.replace(from, () => to); };
put('<!--SITE_CSS-->', `<style>${read(D + 'cm-chessboard/chessboard.css')}</style>\n<style>${site}</style>`);
put('<!--LICENSES-->', `<!--\n${licenses}\n-->`);
put('<!--SPRITE-->', `<div id="cm-chessboard-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">${read(D + 'cm-chessboard/pieces/standard.svg').replace(/<\?xml[^>]*>/, '')}</div>`);
put('<!--DATA-->', `<script type="application/json" id="data">${data}</script>`);
put('<!--CODE-->', `<script type="module">${outputFiles[0].text.replaceAll('</script', '<\\/script')}</script>`);
writeFileSync(D + 'course-tal.html', html);
console.log('course-tal.html', Buffer.byteLength(html), 'bytes');
