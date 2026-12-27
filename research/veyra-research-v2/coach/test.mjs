// Opens dist/ in headless Chromium, checks every lesson, plays a move live, saves screenshots.
// Run after build.mjs and bundle.mjs:  PLAYWRIGHT=/path/to/playwright/index.mjs node test.mjs
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { Chess } from '../scripts/lib/engine.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const D = new URL('./dist/', import.meta.url).pathname, HERE = new URL('./', import.meta.url).pathname;
const results = []; const check = (name, checked, failures) => results.push({ name, checked, failed: failures.length, examples: failures.slice(0, 5) });
const { lessons } = JSON.parse(readFileSync(D + 'lessons.json', 'utf8'));
// Every line must replay legally, and every material claim must match the replayed boards.
const bad = []; let moves = 0;
for (const l of lessons) for (const [kind, steps] of [['bad', l.bad], ['good', l.good]]) { const c = new Chess(l.fen);
  for (const s of steps) { const m = c.move(s.san); moves++; if (!m || m.from !== s.from || m.to !== s.to || c.fen() !== s.fen) { bad.push(l.id + ':' + kind + ':' + s.san); break; } } }
check('lesson_lines_replay', moves, bad);
check('bad_line_starts_with_played_move', lessons.length, lessons.filter((l) => l.bad[0].san !== l.played.san || l.good[0].san !== l.best.san).map((l) => l.id));
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const bal = (fen, me) => [...fen.split(' ')[0]].reduce((s, ch) => s + (VAL[ch.toLowerCase()] ? ((ch < 'a' ? 'w' : 'b') === me ? 1 : -1) * VAL[ch.toLowerCase()] : 0), 0);
check('material_values_exist_on_a_line', lessons.length, lessons.filter((l) => ['bad', 'good'].some((k) => l.material[k] !== 0 && !l[k].some((s) => bal(s.fen, l.side) - bal(l.fen, l.side) === l.material[k]))).map((l) => l.id));
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml' };
const server = createServer((q, r) => { const f = D + (q.url === '/' ? 'index.html' : q.url.split('?')[0].slice(1)); if (!existsSync(f)) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[f.slice(f.lastIndexOf('.'))] ?? 'text/plain' }); r.end(readFileSync(f)); }).listen(0);
const browser = await chromium.launch(), page = await browser.newPage({ viewport: { width: 1000, height: 900 } }), errors = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForSelector('#board .pieces-layer use, #board .pieces use', { timeout: 20000 });
const ui = [];
for (let n = 0; n < lessons.length; n++) { await page.selectOption('#pick', String(n));
  for (const tab of ['#tabBad', '#tabGood']) { await page.click(tab); let clicks = 0; while (await page.isEnabled('#next')) { await page.click('#next'); clicks++; } if (clicks !== lessons[n][tab === '#tabBad' ? 'bad' : 'good'].length) ui.push(lessons[n].id + tab); } }
check('ui_steps_through_every_line', lessons.length * 2, ui);
// What is drawn must be the position in the data. Fresh page, so no animations are still queued.
await page.reload(); await page.waitForSelector('#board [data-square]');
const drawn = () => page.evaluate(() => [...document.querySelectorAll('#board .pieces > [data-square]')].map((e) => e.getAttribute('data-piece') + e.getAttribute('data-square')).sort().join(' '));
const expected = (fen) => fen.split(' ')[0].split('/').flatMap((row, i) => { const out = []; let f = 0; for (const ch of row) { if (ch >= '1' && ch <= '8') f += +ch; else { out.push((ch < 'a' ? 'w' : 'b') + ch.toLowerCase() + 'abcdefgh'[f] + (8 - i)); f++; } } return out; }).sort().join(' ');
const wrong = []; let compared = 0;
for (let k = 0; k < lessons.length; k++) { await page.selectOption('#pick', String(k)); await page.waitForTimeout(700); compared++; if (await drawn() !== expected(lessons[k].fen)) wrong.push(lessons[k].id + ':start');
  await page.click('#next'); await page.click('#next'); await page.waitForTimeout(800); compared++; if (await drawn() !== expected(lessons[k].bad[1].fen)) wrong.push(lessons[k].id + ':step2'); }
check('drawn_board_matches_data', compared, wrong);
// The side to move is at the bottom, also when lessons are switched faster than the board animates.
const bottom = () => page.evaluate(() => (document.querySelector('rect[data-square=a1]').getBoundingClientRect().x < document.querySelector('rect[data-square=h8]').getBoundingClientRect().x ? 'w' : 'b'));
const turned = []; for (let k = 0; k < lessons.length; k++) { await page.selectOption('#pick', String(k)); await page.waitForTimeout(700); if (await bottom() !== lessons[k].side) turned.push(lessons[k].id); }
check('side_to_move_at_bottom', lessons.length, turned);
await page.reload(); await page.waitForSelector('#board [data-square]');
for (let k = 0; k < lessons.length; k++) await page.selectOption('#pick', String(k));
await page.waitForTimeout(6000);
const last = lessons[lessons.length - 1];
check('fast_switching_ends_on_last_lesson', 1, (await bottom()) === last.side && (await drawn()) === expected(last.fen) ? [] : [last.id]);
await page.reload(); await page.waitForSelector('#board [data-square]');
const n = lessons.findIndex((l) => l.id === 'tal-a40a029-023');
await page.selectOption('#pick', String(n)); await page.waitForTimeout(1200); await page.screenshot({ path: HERE + 'screenshot-lesson.png' });
await page.click('#tabTry');
const click = async (square) => { const b = await page.locator('#board svg.cm-chessboard').boundingBox(); const white = lessons[n].side === 'w', f = square.charCodeAt(0) - 97, r = +square[1];
  await page.mouse.click(b.x + ((white ? f : 7 - f) + 0.5) * b.width / 8, b.y + ((white ? 8 - r : r - 1) + 0.5) * b.height / 8); };
await click('h2'); await click('h3'); const t = Date.now();
await page.waitForFunction(() => /שיחקת h3\./.test(document.querySelector('#summary').textContent), null, { timeout: 90000 }).catch(() => {});
const live = await page.textContent('#summary'); const liveMs = Date.now() - t;
check('live_move_is_explained_in_browser', 1, /שיחקת h3\./.test(live) ? [] : [live.slice(0, 200)]);
await page.waitForTimeout(1500); await page.screenshot({ path: HERE + 'screenshot-try.png' });
await page.setViewportSize({ width: 390, height: 844 });
check('no_sideways_scroll_on_phone', 1, (await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)) ? ['overflow'] : []);
check('no_page_errors', 1, errors);
// The single file must work from disk, with no server.
if (existsSync(D + 'coach.html')) { const one = await browser.newPage(), oneErrors = []; one.on('pageerror', (e) => oneErrors.push(e.message)); one.on('console', (m) => { if (m.type() === 'error') oneErrors.push(m.text()); });
  await one.goto('file://' + D + 'coach.html'); await one.waitForSelector('#board .pieces > [data-square]', { timeout: 20000 }).catch(() => oneErrors.push('no board'));
  check('single_file_opens_from_disk', 1, oneErrors); }
await browser.close(); server.close();
writeFileSync(HERE + 'test-results.json', JSON.stringify(results, null, 1));
for (const r of results) console.log(r.failed ? 'FAIL' : 'PASS', r.name, r.checked, r.failed, r.examples.join(' | '));
console.log('live analysis ms', liveMs, live);
