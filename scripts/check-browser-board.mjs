import assert from 'node:assert/strict';
import { mkdir, copyFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const port = 4173;
const baseUrl = 'http://127.0.0.1:' + port;
const VIDEO_DIR = 'artifacts/user-journey';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  stdio: 'ignore',
  env: { ...process.env, NODE_ENV: 'test' },
});
let browser;
let context;
let page;
let video;
try {
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const response = await fetch(baseUrl);
      if (response.ok) { ready = true; break; }
    } catch {}
    await delay(500);
  }
  assert.ok(ready, 'Vite preview server should start');
  await mkdir('artifacts/chess-board', { recursive: true });
  await mkdir(VIDEO_DIR, { recursive: true });
  browser = await chromium.launch({ headless: true });
  context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1, recordVideo: { dir: VIDEO_DIR } });
  page = await context.newPage();
  video = page.video();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') console.log('BROWSER_CONSOLE_ERROR=' + message.text()); });
  page.on('response', response => { if (response.url().includes('/api/auth')) console.log('AUTH_RESPONSE=' + response.status() + ' ' + response.url()); });
  await page.addInitScript(() => localStorage.setItem('tabia_onboarding_seen', '1'));
  await page.route('**/api/auth**', async route => {
    const url = new URL(route.request().url());
    const action = url.searchParams.get('action');
    if (action === 'status') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, configured: true, data: { configured: true } }) });
    } else if (action === 'session') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, authenticated: true, user: { id: 'browser-test-user', email: 'browser-test@example.invalid' } }) });
    } else {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    }
  });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.locator('[data-home-destination="archive"]').first().click();
  await page.getByRole('button', { name: 'לוח וניתוח', exact: true }).click();
  await page.getByRole('heading', { name: 'מאמן שחמט' }).waitFor({ state: 'visible', timeout: 20000 });
  const pgn = '[Event "Browser board smoke test"]\n[White "Test White"]\n[Black "Test Black"]\n[Result "*"]\n\n1. e4 e5 2. Nf3 Nc6 *';
  await page.getByPlaceholder('הדבק PGN כאן').fill(pgn);
  await page.getByRole('button', { name: 'טען משחק', exact: true }).click();
  await page.getByText('נטען 4 מהלכים.').waitFor({ state: 'visible', timeout: 10000 });
  const board = page.locator('.board');
  await board.locator('svg').first().waitFor({ state: 'visible', timeout: 15000 });
  const svgCount = await board.locator('svg').count();
  const svgNodeCount = await board.locator('svg *').count();
  assert.ok(svgCount >= 1, 'chessboard SVG should render');
  assert.ok(svgNodeCount >= 40, 'chessboard should render squares and pieces, not an empty container');
  await page.screenshot({ path: 'artifacts/chess-board/01-board-loaded.png', fullPage: true });
  const initialSelected = page.locator('.move-item.selected');
  await initialSelected.waitFor({ state: 'visible' });
  await page.locator('.move-item').nth(2).click();
  await page.locator('.move-item').nth(2).waitFor({ state: 'visible' });
  assert.ok(await page.locator('.move-item').nth(2).evaluate(el => el.classList.contains('selected')), 'selecting a move should update selected move state');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'artifacts/chess-board/02-board-after-move-selection.png', fullPage: true });
  assert.deepEqual(pageErrors, [], 'browser must not raise uncaught page errors');
  const report = {
    passed: true,
    pgnLoaded: true,
    moveCount: 4,
    boardSvgCount: svgCount,
    boardSvgNodeCount: svgNodeCount,
    moveSelectionUpdates: true,
    uncaughtPageErrors: pageErrors,
    screenshots: ['artifacts/chess-board/01-board-loaded.png', 'artifacts/chess-board/02-board-after-move-selection.png'],
    video: VIDEO_DIR + '/01-board-smoke.webm',
  };
  await (await import('node:fs/promises')).writeFile('artifacts/chess-board/report.json', JSON.stringify(report, null, 2) + '\n');
  console.log('PASS: browser board smoke test: ' + JSON.stringify(report));
} catch (error) {
  try {
    await mkdir('artifacts/chess-board', { recursive: true });
    if (page) await page.screenshot({ path: 'artifacts/chess-board/failure.png', fullPage: true });
    const bodyText = page ? await page.locator('body').innerText().catch(() => '') : '';
    console.log('BROWSER_FAILURE_BODY=' + bodyText.slice(0, 2500));
    console.log('BROWSER_FAILURE_ERRORS=' + JSON.stringify(page ? pageErrors : []));
    await (await import('node:fs/promises')).writeFile('artifacts/chess-board/failure.txt', String(error?.stack || error) + '\\n\\nBODY:\\n' + bodyText + '\\n');
  } catch {}
  throw error;
} finally {
  if (context) await context.close();
  if (video) await copyFile(await video.path(), VIDEO_DIR + '/01-board-smoke.webm');
  if (browser) await browser.close();
  server.kill('SIGTERM');
}
