// A piece that the learner moved must never travel back to where it came from (the fault fixed in PR 215).
//   node scripts/test-motion.mjs
const CS = new URL('../', import.meta.url).pathname;
const { chromium } = await import(process.env.PLAYWRIGHT ?? '/opt/npm-tools/node_modules/playwright/index.mjs');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto('file://' + CS + 'dist/course-tal.html');
const { courses } = JSON.parse(await page.locator('#data').textContent());
const ch = courses[0].chapters[0];
await page.locator('[data-course="short-1"] button').click();
await page.locator('[data-item^="short-1:g"]').click();
let failures = 0, checked = 0;
const centre = async (square) => {
  const box = await page.locator('#board').boundingBox(), f = square.charCodeAt(0) - 97, r = Number(square[1]) - 1, white = ch.color === 'w';
  return { x: box.x + ((white ? f : 7 - f) + 0.5) * box.width / 8, y: box.y + ((white ? 7 - r : r) + 0.5) * box.height / 8 };
};
for (const [k, p] of ch.plies.entries()) {
  if (!p.mine) continue;
  if (checked === 10) break;
  await page.waitForFunction((n) => document.querySelector('.course-main > p.muted')?.textContent.startsWith(`מהלך ${n} `) && document.querySelector('.say')?.textContent.includes('תורך'), k + 1, { timeout: 60000 });
  await page.waitForTimeout(500);
  const from = p.uci.slice(0, 2), a = await centre(from), b = await centre(p.uci.slice(2, 4));
  await page.mouse.click(a.x, a.y);
  // from the accepting tap until the board settles, every frame: once the square is left, does a piece return to it?
  await page.evaluate(({ x, y }) => {
    window.watch = new Promise((done) => {
      let left = false, back = 0; const start = performance.now();
      const tick = () => {
        const on = [...document.querySelectorAll('#board [data-piece][data-square]')].some((g) => {
          const r = g.getBoundingClientRect();
          return r.width && Math.hypot(r.x + r.width / 2 - x, r.y + r.height / 2 - y) < r.width * 0.45;
        });
        if (!on) left = true; else if (left) back++;
        performance.now() - start < 1500 ? requestAnimationFrame(tick) : done(left ? back : -1);
      };
      requestAnimationFrame(tick);
    });
  }, a);
  await page.mouse.click(b.x, b.y);
  const back = await page.evaluate(() => window.watch);
  checked++;
  if (back) { failures++; console.log('FAIL piece came back', p.san, 'frames', back); }
  const why = page.locator('.options .btn');
  if (p.why) await why.nth(p.why.answer).click();
  await page.getByRole('button', { name: 'המשך', exact: true }).click();
}
if (errors.length) { failures++; console.log(errors.slice(0, 3)); }
await browser.close();
console.log(`${checked} moves watched, ${failures} failures`);
process.exit(failures ? 1 : 0);
