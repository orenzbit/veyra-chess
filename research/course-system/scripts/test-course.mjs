// Checks every built course, then plays the page in a browser the way a learner would.
//   node scripts/test-course.mjs data
//   node scripts/test-course.mjs play <screenshot-dir>
import { readFileSync, mkdirSync } from 'node:fs';
import { Chess } from '../../veyra-research-v2/scripts/lib/engine.mjs';
import { facts } from './reasons.mjs';

const CS = new URL('../', import.meta.url).pathname;
const courses = JSON.parse(readFileSync(CS + 'work/course-data.json', 'utf8'));
const key = (fen) => fen.split(' ').slice(0, 4).join(' ');
const apply = (fen, u) => { const c = new Chess(fen); return c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }) ? c.fen() : null; };
const uciOf = (m) => m.from + m.to + (m.promotion ?? '');
let failures = 0, checks = 0;
const check = (ok, what) => { checks++; if (!ok) { failures++; if (failures <= 15) console.log('FAIL', what); } };

const mode = process.argv[2] ?? 'data';
if (mode === 'data') {
  const asked = new Map();
  const question = (p, where) => {
    check(!asked.has(key(p.fen)), `asked twice: ${where} and ${asked.get(key(p.fen))}`);
    asked.set(key(p.fen), where);
    const legal = new Chess(p.fen).moves({ verbose: true }).map(uciOf);
    check(legal.length === Object.keys(p.table).length && legal.every((u) => p.table[u]), `table misses a legal move: ${where}`);
    check(p.table[p.uci]?.[0] === 2, `Tal's move is not graded as good as itself: ${where}`);
    for (const [u, [, reply]] of Object.entries(p.table)) if (reply) check(apply(apply(p.fen, u), reply) !== null, `illegal reply ${u} ${reply}: ${where}`);
    if (p.why) {
      const f = facts(p.fen, p.uci);
      check(p.why.keys.length === 4 && new Set(p.why.keys).size === 4, `four different reasons: ${where}`);
      p.why.keys.forEach((k, n) => check(Boolean(f[k]) === (n === p.why.answer), `reason ${k} is ${f[k]}: ${where}`));
    }
  };
  for (const c of courses) {
    for (const ch of c.chapters) {
      let fen = null;
      ch.plies.forEach((p, k) => {
        if (fen) check(key(fen) === key(p.fen), `moves do not connect: ${c.id} ${ch.game} ply ${k}`);
        fen = apply(p.fen, p.uci);
        check(fen !== null, `illegal move: ${c.id} ${ch.game} ply ${k}`);
        check(typeof p.cls === 'string' && p.white >= 0 && p.white <= 100, `no classification: ${c.id} ${ch.game} ply ${k}`);
        if (p.mine) question(p, `${c.id} game ${ch.game} ply ${k}`);
      });
    }
    c.exams.forEach((e, n) => { check(e.length === 10, `${c.id} exam ${n + 1} has ${e.length}`); e.forEach((p, k) => question(p, `${c.id} exam ${n + 1} #${k + 1}`)); });
  }
  const plies = courses.flatMap((c) => c.chapters.flatMap((x) => x.plies)), mine = plies.filter((p) => p.mine);
  console.log('courses', courses.length, 'games', courses.reduce((n, c) => n + c.chapters.length, 0), 'questions', mine.length, 'why', mine.filter((p) => p.why).length,
    'decisive', mine.filter((p) => p.decisive).length, 'with bot', mine.filter((p) => p.bot).length, 'exam positions', courses.reduce((n, c) => n + c.exams.flat().length, 0), 'book plies', plies.filter((p) => p.cls === 'book').length);
  console.log(`${checks} checks, ${failures} failures`);
  process.exit(failures ? 1 : 0);
}

/* play */
const shots = process.argv[3] ?? CS + 'work/shots';
mkdirSync(shots, { recursive: true });
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/npm-tools/node_modules/playwright/index.mjs');
const browser = await chromium.launch();
const errors = [];
async function open(viewport) {
  const page = await browser.newPage({ viewport });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('file://' + CS + 'dist/course-tal.html');
  return page;
}
const click = async (page, square, orientation) => {
  const box = await page.locator('#board').boundingBox();
  const f = square.charCodeAt(0) - 97, r = Number(square[1]) - 1, white = orientation === 'w';
  await page.mouse.click(box.x + ((white ? f : 7 - f) + 0.5) * box.width / 8, box.y + ((white ? 7 - r : r) + 0.5) * box.height / 8);
};
const move = async (page, uci, orientation) => { await click(page, uci.slice(0, 2), orientation); await click(page, uci.slice(2, 4), orientation); };
const button = (page, name) => page.getByRole('button', { name, exact: true });
const text = (page) => page.locator('.side .panel').innerText();
const shot = (page, name) => page.screenshot({ path: `${shots}/${name}.png`, fullPage: true });

const page = await open({ width: 390, height: 844 });
await shot(page, '1-home');
const course = courses[0], ch = course.chapters[0];
await page.locator(`[data-course="${course.id}"] button`).click();
await shot(page, '2-course');
await page.locator(`[data-item="${course.id}:g${ch.game}"]`).click();
let wrongDone = false, alsoDone = false, shotAsk = false, shotReveal = false, questions = 0;
for (let k = 0; k < ch.plies.length; k++) {
  const p = ch.plies[k];
  if (!p.mine) continue;
  await page.waitForFunction((n) => document.querySelector('.course-main > p.muted')?.textContent.startsWith(`מהלך ${n} `) && document.querySelector('.say')?.textContent.includes('תורך'), k + 1, { timeout: 60000 });
  await page.waitForTimeout(350);
  if (!shotAsk && k > 10) { shotAsk = true; await shot(page, '3-question'); }
  const wrong = Object.entries(p.table).find(([u, [g, r]]) => g === 0 && r && u.length === 4)?.[0];
  const also = Object.entries(p.table).find(([u, [g]]) => g === 2 && u !== p.uci && u.length === 4)?.[0];
  if (!wrongDone && wrong && k > 8) {
    wrongDone = true;
    await move(page, wrong, ch.color);
    await button(page, 'נסה שוב').waitFor();
    check((await text(page)).includes('היריב היה עונה'), 'a wrong move shows the answer to it');
    await shot(page, '4-wrong');
    await button(page, 'נסה שוב').click();
    await page.waitForTimeout(500);
    await move(page, p.uci, ch.color);
    await page.waitForFunction(() => document.querySelector('.say').textContent.includes('טל שיחק'));
    check((await text(page)).includes('נכון'), 'second try is accepted');
  } else if (!alsoDone && also && k > 14) {
    alsoDone = true;
    await move(page, also, ch.color);
    await page.waitForFunction(() => document.querySelector('.say').textContent.includes('טל בחר'));
    check(true, 'an equally good move is accepted');
    await shot(page, '5-also-good');
  } else {
    await move(page, p.uci, ch.color);
    await page.waitForFunction(() => document.querySelector('.say').textContent.includes('בדיוק'), null, { timeout: 15000 });
  }
  questions++;
  if (p.why) {
    await page.locator('.options .btn').nth(p.why.answer).click();
    check(await page.locator('.options .btn.right').count() === 1, 'the right reason is marked');
  }
  if (!shotReveal && p.why && k > 16) { shotReveal = true; await shot(page, '6-reveal'); }
  await button(page, 'המשך').click();
}
await page.waitForFunction(() => document.querySelector('.say')?.textContent.includes('ניקוד:'), null, { timeout: 60000 });
check(questions === ch.plies.filter((p) => p.mine).length, 'every question of the game was reached');
await shot(page, '7-summary');
const summary = await text(page);
console.log(summary.split('\n').slice(0, 5).join(' | '));

await button(page, 'חזרה לקורס').click();
await page.locator(`[data-item="${course.id}:e0"]`).click();
for (const [n, p] of course.exams[0].entries()) {
  await page.waitForFunction((i) => document.querySelector('.course-main > p.muted')?.textContent.startsWith(`עמדה ${i} `) && document.querySelector('.say')?.textContent.includes('בתור'), n + 1);
  await page.waitForTimeout(400);
  const side = p.fen.split(' ')[1];
  if (n === 0) await shot(page, '8-exam');
  const wrong = n < 2 ? Object.entries(p.table).find(([u, [g]]) => g === 0 && u.length === 4)?.[0] : null;
  await move(page, wrong ?? p.uci, side);
  await button(page, 'המשך').click({ timeout: 20000 });
}
await page.waitForFunction(() => /עברת|עוד ניסיון/.test(document.querySelector('.say').textContent));
check((await text(page)).includes('8 מתוך 10') || (await text(page)).includes('10 מתוך 10'), 'exam score is counted');
console.log((await text(page)).split('\n')[0]);

// progress survives a reload, and a long course resumes where it stopped
await page.reload();
check((await page.locator(`[data-course="${course.id}"] button`).innerText()) === 'המשך', 'progress is kept');
const long = courses.find((c) => c.long), first = long.chapters[0];
await page.locator(`[data-course="${long.id}"] button`).click();
await shot(page, '9-long-course');
await page.locator(`[data-item="${long.id}:g${first.game}"]`).click();
await button(page, 'תראה לי').click({ timeout: 30000 });
const at = await page.locator('.course-main > p.muted').innerText();
await button(page, 'כל הקורסים').click();
await page.locator(`[data-course="${long.id}"] button`).click();
await page.locator(`[data-item="${long.id}:g${first.game}"]`).click();
await page.waitForTimeout(1500);
console.log('left at:', at.split(' · ')[0], '| resumed at:', (await page.locator('.course-main > p.muted').innerText()).split(' · ')[0]);

const wide = await open({ width: 1200, height: 900 });
await wide.locator(`[data-course="${long.id}"] button`).click();
await wide.locator(`[data-item="${long.id}:g${first.game}"]`).click();
await wide.getByRole('button', { name: 'תראה לי' }).click({ timeout: 30000 });
await wide.waitForTimeout(1200);
await shot(wide, '10-desktop');
const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check(overflow <= 0, 'no sideways scroll on a phone: ' + overflow);
await browser.close();
check(!errors.length, 'no page errors: ' + errors.slice(0, 3).join(' | '));
console.log(`${checks} checks, ${failures} failures`);
process.exit(failures ? 1 : 0);
