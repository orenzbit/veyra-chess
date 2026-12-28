// Measures today's Tal bot and plain Chessy on the same unseen positions the network was measured on.
// Run: node research/course-system/scripts/measure-bots.mjs <sample size> <part> <parts>
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess, search } from '../../veyra-research-v2/scripts/lib/engine.mjs';
const HERE = new URL('./', import.meta.url).pathname, W = HERE + '../work/', ROOT = HERE + '../../../';
const { chooseBotMoveTimed } = await import(W + 'botjs/bot-engine.js');
const bot = JSON.parse(readFileSync(ROOT + 'public/data/bots/tal.json', 'utf8'));
const [want = 600, part = 0, parts = 1] = process.argv.slice(2).map(Number);
const unseen = readFileSync(W + 'test.jsonl', 'utf8').trim().split('\n').map(JSON.parse).filter((p) => !p.seen);
const step = unseen.length / Math.min(want, unseen.length);
const sample = Array.from({ length: Math.min(want, unseen.length) }, (_, i) => unseen[Math.floor(i * step)]);
let seed = 20261228;
Math.random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647); // same result on every run
const uci = (m) => m && m.from + m.to + (m.promotion ?? '');
const out = [];
for (let i = part; i < sample.length; i += parts) {
  const p = sample[i];
  const game = new Chess();
  for (const u of p.history) game.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  if (game.fen().split(' ').slice(0, 2).join(' ') !== p.fen.split(' ').slice(0, 2).join(' ')) throw new Error('replay mismatch ' + p.game + ':' + p.ply);
  const t = Date.now();
  const today = uci(chooseBotMoveTimed(new Chess(game.fen()), bot, Chess, { deadlineAt: null }).move);
  const chessy = (await search(game.fen(), 300000));
  out.push({ i, played: p.played, net: p.net, today, chessy: chessy.uci, ms: Date.now() - t });
  if (out.length % 10 === 0 || i + parts >= sample.length) writeFileSync(W + `measure-${part}.json`, JSON.stringify(out));
}
writeFileSync(W + `measure-${part}.json`, JSON.stringify(out));
console.log('part', part, 'done', out.length);
