// Drives the built page in a real browser. Run after build-idea.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright');
const CS = new URL('../', import.meta.url).pathname;
const { Chess } = await import(CS + '../../public/vendor/veyra-rules/chess-compat.js');
const { lessons } = JSON.parse(readFileSync(CS + 'work/idea-lessons.json', 'utf8'));
const results = []; const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(ok ? 'PASS' : 'FAIL', name, detail); };

check('lessons_exist', lessons.length > 0, lessons.length);
check('no_position_twice', new Set(lessons.map((l) => l.key)).size === lessons.length);
const long = lessons.filter((l) => l.why.length > 90);
check('every_why_fits_line_and_a_half', !long.length, long.map((l) => l.why.length).join(','));
check('every_lesson_has_a_reason', lessons.every((l) => l.why && l.whyKind));
let legal = true;
for (const l of lessons) { const c = new Chess(l.fen); for (const m of l.line) { try { if (!c.move({ from: m.from, to: m.to, promotion: m.u[4] })) legal = false; } catch { legal = false; } } }
check('every_line_is_legal', legal);
check('lesson_move_differs_from_what_was_played', lessons.every((l) => l.line[0].u !== l.played.u));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 420, height: 860 } });
const errors = [], outside = [];
page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) outside.push(r.url()); });
await page.goto('file://' + CS + 'dist/idea-tal.html');
await page.waitForFunction(() => window.veyraIdea?.state.cur, null, { timeout: 30000 });
const state = () => page.evaluate(() => { const s = window.veyraIdea.state; return { key: s.cur.key, side: s.cur.side, step: s.step, busy: s.busy, fen: s.fen, line: s.cur.line, done: s.done }; });
const square = (s) => page.locator(`#board [data-square="${s}"]`).last();
const move = async (u) => { await square(u.slice(0, 2)).click({ force: true }); await square(u.slice(2, 4)).click({ force: true }); };
const idle = () => page.waitForFunction(() => !window.veyraIdea.state.busy, null, { timeout: 60000 });
const say = () => page.locator('#say').innerText();

await page.waitForTimeout(600);
let s = await state();
check('opens_with_the_question', (await say()).includes('מה הרעיון'));
check('answer_is_not_shown', !(await say()).includes('למה'));
// wrong move first: any legal move that is not the lesson's
const c = new Chess(s.fen);
const other = c.moves({ verbose: true }).map((m) => m.from + m.to).find((u) => u !== s.line[0].u.slice(0, 4));
await move(other);
await page.waitForFunction(() => document.querySelector('#say').innerText.includes('נסה שוב'), null, { timeout: 60000 });
check('wrong_move_gets_an_answer', true, (await say()).replaceAll('\n', ' | '));
await idle(); s = await state();
check('wrong_move_allows_retry_from_same_position', s.step === 0 && !(await say()).includes('למה'));
await page.screenshot({ path: CS + 'work/shot-wrong.png' });
for (let i = 0; i < s.line.length; i += 2) {
  await move(s.line[i].u); await page.waitForTimeout(200); await idle(); await page.waitForTimeout(300);
}
const end = await say();
check('correct_line_is_praised_and_explained', end.includes('נכון') && end.includes('למה:'), end.replaceAll('\n', ' | '));
await page.screenshot({ path: CS + 'work/shot-end.png' });
const first = s.key;
await page.click('#next'); await page.waitForTimeout(500);
const n = await state();
check('next_lesson_is_new', n.key !== first && !n.done[n.key]);
await page.reload(); await page.waitForFunction(() => window.veyraIdea?.state.cur, null, { timeout: 30000 });
check('solved_position_is_not_served_again', (await state()).key !== first);
check('no_requests_outside_the_file', !outside.length, outside.slice(0, 3).join(' '));
check('no_page_errors', !errors.length, errors.slice(0, 3).join(' | '));
await browser.close();
writeFileSync(CS + 'test-idea-results.json', JSON.stringify(results, null, 1));
console.log(results.filter((r) => r.ok).length + '/' + results.length);
process.exit(results.every((r) => r.ok) ? 0 : 1);
