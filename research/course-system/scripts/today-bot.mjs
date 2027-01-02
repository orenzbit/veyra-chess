// Today's product bot on the positions of a .cands file: node scripts/today-bot.mjs <file.cands> <bot id> [max positions]
import { readFileSync } from 'node:fs';
import { Chess } from '../../veyra-research-v2/scripts/lib/engine.mjs';
const ROOT = new URL('../../../', import.meta.url).pathname, W = new URL('../work/', import.meta.url).pathname;
const { chooseBotMoveTimed } = await import(W + 'botjs/bot-engine.js');
const [file, id, max = '1e9'] = process.argv.slice(2);
const bot = JSON.parse(readFileSync(ROOT + `public/data/bots/${id}.json`, 'utf8'));
let seed = 20261228;
Math.random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647); // same result on every run
const all = readFileSync(file, 'utf8').trim().split('\n').map(JSON.parse);
const step = Math.max(1, all.length / Number(max));
const rows = Array.from({ length: Math.min(all.length, Number(max)) }, (_, i) => all[Math.floor(i * step)]);
let hit = 0;
for (const r of rows) {
  const game = new Chess();
  for (const u of r.history) game.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
  const m = chooseBotMoveTimed(game, bot, Chess, { deadlineAt: null }).move;
  hit += m && m.from + m.to + (m.promotion ?? '') === r.played;
}
console.log(`today's ${id} bot: n=${rows.length} ${((100 * hit) / rows.length).toFixed(2)}%`);
