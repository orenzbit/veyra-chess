// One status per source record; gap reconciliation; leak control. Writes manifest.csv, game-ledger.csv, coverage.md, evidence/reconciliation.json
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { OUT, ROOT, PLAYERS, prod, csv, sha } from './common.mjs';
const data = Object.fromEntries(PLAYERS.map((p) => [p.id, JSON.parse(readFileSync(`${OUT}work/${p.id}.parsed.json`))]));
const ok = (m) => m === 'full' || m === 'initial';
const surname = (s) => String(s).split(/[, ]/)[0].toLowerCase();
const nearKey = (r) => r.uci && r.uci.length >= 40 ? [r.h.Date.slice(0, 4), surname(r.h.White), surname(r.h.Black), r.uci.slice(0, 40).join(' ')].join('|') : null;
const holdGid = new Set(), holdNear = new Set();
for (const rows of Object.values(data)) for (const r of rows) if (r.ok && r.index % 10 === 0) { holdGid.add(r.gid); if (nearKey(r)) holdNear.add(nearKey(r)); }
const files = new Map();
for (const p of PLAYERS) for (const r of data[p.id]) if (r.ok) (files.get(r.gid) || files.set(r.gid, new Set()).get(r.gid)).add(p.id);
const ledger = [], recon = [];
for (const p of PLAYERS) {
  const source = prod.sources.find((s) => s.id === p.id), seen = new Set();
  const profile = JSON.parse(readFileSync(`${ROOT}public/data/bots/${p.id}.json`));
  const gap = { titles: data[p.id].length, identity: 0, bothMatched: 0, fast: 0, simul: 0, parseFail: 0, short: 0, reproduced: 0 };
  for (const r of data[p.id]) {
    // Gap reconciliation follows the production filter order.
    if (r.pw === r.pb) gap[r.pw ? 'bothMatched' : 'identity']++;
    else if (!source.keepAllGames && (r.venue === 'fast' || r.venue === 'simul')) gap[r.venue]++;
    else if (!r.ok) gap.parseFail++;
    else if (r.uci.length < 8) gap.short++;
    else gap.reproduced++;
    const sides = [['w', r.w], ['b', r.b]].filter(([, m]) => m !== 'none');
    const color = sides.length === 1 && ok(sides[0][1]) ? sides[0][0] : '';
    const venue = /blind/i.test(r.h.Event + r.h.Site) ? 'blindfold' : r.venue;
    let status, reason = '';
    const dupKey = r.ok ? (r.uci.length >= 40 ? r.gid : r.gid + surname(r.h.White) + surname(r.h.Black) + r.h.Date.slice(0, 4)) : '';
    if (!r.ok) { status = 'corrupt'; reason = r.reason; }
    else if (!color) { status = 'unattributed'; reason = sides.length > 1 ? 'both_sides' : sides[0]?.[1] || 'name_not_found'; }
    else if (r.uci.length < 8) { status = 'too_short'; reason = `${r.uci.length}_plies`; }
    else if (seen.has(dupKey)) { status = 'duplicate'; reason = 'same_player_same_moves'; }
    else if (r.index % 10 === 0) { status = 'holdout'; reason = 'index_mod_10'; }
    else if (holdGid.has(r.gid) || holdNear.has(nearKey(r))) { status = 'holdout_leak_removed'; reason = holdGid.has(r.gid) ? 'exact' : 'near_40ply'; }
    else if (venue === 'fast' || venue === 'simul' || venue === 'blindfold') { status = 'separate_' + venue; reason = 'event_or_site'; }
    else { status = 'train'; reason = venue === 'classical' ? 'classical' : 'time_control_unknown'; }
    if (r.ok && color && r.uci.length >= 8) seen.add(dupKey);
    ledger.push({ player: p.id, file: p.file, index: r.index, game_id: r.gid.slice(0, 16), attribution_id: r.gid ? `${p.id}:${r.gid.slice(0, 16)}` : '',
      color, white: r.h.White, black: r.h.Black, date: r.h.Date, event: r.h.Event, result: r.result, eco: r.h.ECO, tempo: venue, plies: r.uci?.length || 0,
      start_position: r.startFen && !r.startFen.startsWith('rnbqkbnr/pppppppp/8') ? r.startFen : 'standard',
      shared_with: r.ok ? [...files.get(r.gid)].filter((x) => x !== p.id).join(';') : '', status, reason });
  }
  recon.push({ player: p.id, ...gap, profile: profile.sourceGameCount, profileTrain: profile.trainingGameCount, profileHoldout: profile.holdoutGameCount,
    residual: gap.reproduced - profile.sourceGameCount, shaMatches: profile.sourceSha256 ? profile.sourceSha256 === sha(readFileSync(ROOT + p.file)) : 'not_recorded' });
}
writeFileSync(OUT + 'game-ledger.csv', csv(ledger, Object.keys(ledger[0])));
writeFileSync(OUT + 'work/ledger.json', JSON.stringify(ledger));
writeFileSync(OUT + 'evidence/reconciliation.json', JSON.stringify(recon, null, 1));
// Manifest: every game source found in the tree.
const tree = execSync('git ls-files', { cwd: ROOT }).toString().split('\n').filter((f) => /\.(pgn|zip)$|openings\.json|championship-replies|move-replies|repertoire|puzzle-seed|masters-notes|data-src\/.*\.(txt|json)$/i.test(f) && !f.startsWith('research/'));
const man = tree.map((f) => {
  const b = readFileSync(ROOT + f), player = PLAYERS.find((p) => p.file === f);
  const role = player ? 'historical_legend (analyzed)' : /orenzbit/.test(f) ? 'personal (not analyzed)' : /fixtures/.test(f) ? 'test_fixture (not analyzed)'
    : /100_games|experiment/.test(f) ? 'experiment (not analyzed)' : /zip$/.test(f) ? 'archive (software, listed only)' : 'embedded_dataset (not training data)';
  return { source: f, version: 'sha256:' + sha(b).slice(0, 16), bytes: b.length, event_records: /pgn$/.test(f) ? (b.toString().match(/^\[Event /gm) || []).length : '',
    role, usage_rights: player ? 'unverified: upstream origin not recorded; no redistribution assumed' : 'unverified' };
});
writeFileSync(OUT + 'manifest.csv', csv(man, Object.keys(man[0])));
const statuses = [...new Set(ledger.map((r) => r.status))];
const n = (p, s) => ledger.filter((r) => r.player === p && r.status === s).length;
let md = '# כיסוי והתאמה\n\n## סטטוס יחיד לכל רשומה\n\n| שחקן | ' + statuses.join(' | ') + ' | סה״כ |\n|' + '---|'.repeat(statuses.length + 2) + '\n';
for (const p of PLAYERS) md += `| ${p.id} | ${statuses.map((s) => n(p.id, s)).join(' | ')} | ${data[p.id].length} |\n`;
md += `| **סה״כ** | ${statuses.map((s) => ledger.filter((r) => r.status === s).length).join(' | ')} | ${ledger.length} |\n\n## הפער בין כותרות Event לפרופילים (לפי סדר הסינון של סקריפט הייצור)\n\n`;
const keys = ['titles', 'identity', 'bothMatched', 'fast', 'simul', 'parseFail', 'short', 'reproduced', 'profile', 'residual', 'shaMatches'];
md += '| player | ' + keys.join(' | ') + ' |\n|' + '---|'.repeat(keys.length + 1) + '\n' + recon.map((r) => `| ${r.player} | ${keys.map((k) => r[k]).join(' | ')} |`).join('\n') + '\n';
writeFileSync(OUT + 'coverage.md', md);
console.log(md);
