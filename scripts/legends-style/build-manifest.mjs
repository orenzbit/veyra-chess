// Audit-only manifest: hashes and aggregate counts. No moves, no PGN text, no profiles.
// Usage: node scripts/legends-style/build-manifest.mjs [shard shards] | --merge
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { sha256, PARSER_VERSION } from './core.mjs';
import { splitRecords, parseGame, identity, speedClass } from './pgn.mjs';
import { PLAYERS } from './players.mjs';

const OUT = 'docs/legends-style/manifest.json';
const TMP = 'work/legends-style';
await mkdir(TMP, { recursive: true });
const bump = (o, k) => { o[k] = (o[k] || 0) + 1; };

if (process.argv[2] !== '--merge') {
  const [shard, shards] = [Number(process.argv[2] || 0), Number(process.argv[3] || 1)];
  for (const [i, player] of PLAYERS.entries()) {
    if (i % shards !== shard) continue;
    const raw = await readFile(player.file);
    let text = raw.toString('utf8');
    if (text.includes('\uFFFD')) text = raw.toString('latin1');
    const games = [];
    for (const record of splitRecords(text.replace(/^\uFEFF/, ''))) {
      const g = parseGame(record);
      const h = g.headers;
      const w = identity(h.White, player.aliases), b = identity(h.Black, player.aliases);
      games.push({ ok: g.ok, reason: g.reason, id: g.id, result: g.result, plies: g.uci?.length, w, b,
        name: w !== 'none' ? h.White : b !== 'none' ? h.Black : null, speed: speedClass(h),
        year: /^\d{4}/.test(h.Date || '') ? Number(h.Date.slice(0, 4)) : null });
    }
    await writeFile(`${TMP}/${player.id}.json`, JSON.stringify({ sha256: sha256(raw), games }));
    console.log('parsed', player.id, games.length);
  }
} else {
  const seen = new Map();
  const files = [];
  for (const player of PLAYERS) {
    const { sha256: digest, games } = JSON.parse(await readFile(`${TMP}/${player.id}.json`, 'utf8'));
    const f = { id: player.id, file: player.file, sha256: digest, source: 'file committed in this repository; upstream origin unknown',
      rights: player.rights, records: games.length, accepted: 0, rejected: {}, duplicates: { withinFile: 0, acrossFiles: 0 },
      nameVariants: {}, identityMatch: { full: 0, initialOnly: 0 }, side: { w: 0, b: 0 }, outcome: { win: 0, loss: 0, draw: 0, unknown: 0 },
      speed: {}, years: { min: null, max: null, unknown: 0 } };
    for (const g of games) {
      if (!g.ok) { bump(f.rejected, g.reason.replace(/@\d+$/, '')); continue; }
      const sides = [['w', g.w], ['b', g.b]].filter(([, m]) => m !== 'none');
      if (sides.length !== 1) { bump(f.rejected, sides.length ? 'identity-both-sides' : 'identity-unresolved'); continue; }
      if (sides[0][1] === 'team' || sides[0][1] === 'conflict') { bump(f.rejected, 'identity-' + sides[0][1]); continue; }
      const prior = seen.get(g.id);
      if (prior) { f.duplicates[prior === player.id ? 'withinFile' : 'acrossFiles']++; continue; }
      seen.set(g.id, player.id);
      const [side, match] = sides[0];
      f.accepted++;
      f.side[side]++;
      f.identityMatch[match === 'full' ? 'full' : 'initialOnly']++;
      bump(f.nameVariants, g.name);
      f.outcome[g.result === 'unknown' ? 'unknown' : g.result === '1/2-1/2' ? 'draw' : (g.result === '1-0') === (side === 'w') ? 'win' : 'loss']++;
      bump(f.speed, g.speed);
      if (g.year) { f.years.min = Math.min(f.years.min ?? g.year, g.year); f.years.max = Math.max(f.years.max ?? g.year, g.year); } else f.years.unknown++;
    }
    files.push(f);
  }
  await mkdir('docs/legends-style', { recursive: true });
  await writeFile(OUT, JSON.stringify({ parser: PARSER_VERSION, use: 'audit only: no training, no redistribution',
    canonicalId: 'sha256(start FEN | full UCI mainline)', uniqueAcceptedGames: seen.size, files }, null, 1) + '\n');
  console.log('manifest', OUT, seen.size);
}
