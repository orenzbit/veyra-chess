// Applies criteria.md. Writes profiles/<player>.{json,md}, evidence/claims.json
import { readFileSync, writeFileSync } from 'node:fs';
import { OUT, PLAYERS, Chess } from './common.mjs';
import { VAL, fromFen, make, sq } from './board.mjs';
import { FEATURE_NAMES } from './feature-names.mjs';
const J = (f) => JSON.parse(readFileSync(OUT + f));
const games = J('work/features.json'), samples = J('work/samples.json'), ledger = J('work/ledger.json'), totals = J('evidence/decision-totals.json');
// Cluster (game) robust rate and variance.
function rate(list, key, side) {
  let n = 0, s = 0; const cells = [];
  for (const g of list) { const c = g[side][key]; if (c) { n += c[0]; s += c[1]; cells.push(c); } }
  if (!n) return { n: 0, s: 0, r: null, v: null, g: 0 };
  const r = s / n, G = cells.length;
  const v = G > 1 ? cells.reduce((a, c) => a + ((c[1] - r * c[0]) / n) ** 2, 0) * G / (G - 1) : null;
  return { n, s, r, v, g: G };
}
function paired(list, key) {
  const a = rate(list, key, 'me'), b = rate(list, key, 'opp');
  if (!a.n || !b.n) return null;
  let v = 0, G = 0;
  for (const g of list) { const x = g.me[key], y = g.opp[key]; if (!x && !y) continue; G++;
    v += ((x ? (x[1] - a.r * x[0]) / a.n : 0) - (y ? (y[1] - b.r * y[0]) / b.n : 0)) ** 2; }
  const d = a.r - b.r, se = G > 1 ? Math.sqrt(v * G / (G - 1)) : null;
  return { me: a, opp: b, d, se, z: se ? d / se : 0 };
}
const main = (id) => games.filter((g) => g.player === id && g.tempo === 'main');
const quant = (xs, q) => xs.sort((a, b) => a - b)[Math.floor(q * (xs.length - 1))];
const round = (x, k = 4) => x == null ? null : +x.toFixed(k);
const sanLine = (fen, moves) => { const c = new Chess(fen); return moves.map((u) => c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }).san); };
const outcome = (e) => e.result === '1/2-1/2' ? 'תיקו' : (e.result === '1-0') === (e.color === 'w') ? 'ניצחון' : 'הפסד';
const example = (e) => { const line = sanLine(e.fen, [e.move, ...e.continuation]);
  return { game_id: e.game_id, file: e.file, index: e.index, white: e.white, black: e.black, date: e.date, event: e.event, result: e.result, player_outcome: outcome(e),
    color: e.color, move_number: Math.ceil(e.ply / 2), ply: e.ply, fen_before: e.fen, move: line[0], continuation: line.slice(1) }; };
// "supporting" follows the direction of the claim: for a negative difference it is a passed-up opportunity.
function evidence(id, k, diff) {
  const yes = samples[`${id}|${k}|yes`] || [], no = samples[`${id}|${k}|no`] || [];
  const [pro, con] = diff >= 0 ? [yes, no] : [no, yes];
  const win = pro.find((e) => outcome(e) === 'ניצחון'), other = pro.find((e) => outcome(e) !== 'ניצחון');
  return { direction: diff >= 0 ? 'בוחר יותר' : 'בוחר פחות', supporting: [win, other, pro.find((e) => e !== win && e !== other)].filter(Boolean).map(example), counter: con.slice(0, 1).map(example) };
}
// Conversion / defence: descriptive, confounded by strength.
function conversion(id) {
  const parsed = J(`work/${id}.parsed.json`), rows = ledger.filter((r) => r.player === id && r.status === 'train');
  const t = { me_ahead: [0, 0], opp_ahead: [0, 0] };
  for (const r of rows) {
    const g = parsed[r.index]; let s = fromFen(g.startFen), run = 0, lead = null; const seen = new Set();
    for (const u of g.uci) { const from = sq(u.slice(0, 2)), to = sq(u.slice(2, 4)); s = make(s, { from, to, promo: u[4], ep: s.b[from].t === 'p' && to === s.ep });
      const w = s.b.reduce((n, p) => n + (p && p.t !== 'k' ? (p.c === 'w' ? 1 : -1) * VAL[p.t] : 0), 0);
      const who = w >= 2 ? 'w' : w <= -2 ? 'b' : null; run = who && who === lead ? run + 1 : who ? 1 : 0; lead = who; if (run >= 6) seen.add(who); }
    for (const c of seen) { const k = c === r.color ? 'me_ahead' : 'opp_ahead'; t[k][0]++; if (r.result === (c === 'w' ? '1-0' : '0-1')) t[k][1]++; }
  }
  return { definition: 'יתרון חומר 2+ שנשמר 6 חצאי־מסעים; זכייה של הצד המוביל', player: { games: t.me_ahead[0], wins: t.me_ahead[1] }, opponents: { games: t.opp_ahead[0], wins: t.opp_ahead[1] } };
}
const allClaims = [];
for (const p of PLAYERS) {
  const id = p.id, list = main(id), years = list.map((g) => g.year).filter(Boolean);
  const lo = quant([...years], 0.1), hi = quant([...years], 0.9), mid = quant([...years], 0.5);
  const subsets = { white: list.filter((g) => g.color === 'w'), black: list.filter((g) => g.color === 'b'), draws: list.filter((g) => g.res === 'draw'),
    early: list.filter((g) => g.year && g.year <= mid), late: list.filter((g) => g.year > mid) };
  const claims = [];
  for (const k of Object.keys(FEATURE_NAMES)) {
    const key = k + '|all', m = paired(list, key);
    if (!m) { claims.push({ feature: k, label: FEATURE_NAMES[k], status: 'INSUFFICIENT', opportunities: 0 }); continue; }
    const controls = PLAYERS.filter((q) => q.id !== id).map((q) => ({ id: q.id, ...rate(main(q.id).filter((g) => g.year >= lo && g.year <= hi), key, 'me') })).filter((q) => q.n >= 200);
    const pool = controls.length ? controls.reduce((a, q) => a + q.r, 0) / controls.length : null;
    const poolSe = controls.length ? Math.sqrt(controls.reduce((a, q) => a + q.v, 0)) / controls.length : null;
    const poolZ = pool == null ? null : (m.me.r - pool) / Math.sqrt(m.me.v + poolSe ** 2);
    const sub = Object.fromEntries(Object.entries(subsets).map(([n, l]) => { const x = paired(l, key); return [n, x ? { diff: round(x.d), z: round(x.z, 2), opportunities: x.me.n } : null]; }));
    const same = (x) => x && Math.sign(x.diff) === Math.sign(m.d);
    const rel = m.opp.r ? Math.abs(m.d) / m.opp.r : 0;
    let status;
    if (m.me.n < 300 || m.me.g < 100) status = 'INSUFFICIENT';
    else if (Math.abs(m.z) >= 3.6 && rel >= 0.1 && poolZ != null && Math.sign(poolZ) === Math.sign(m.d) && Math.abs(poolZ) >= 1.96 && same(sub.draws) && same(sub.white) && same(sub.black)) status = 'SUPPORTED';
    else if (Math.abs(m.z) >= 1.96 && rel >= 0.1) status = 'WEAK';
    else status = 'NOT_DISTINCT';
    const failed = status === 'WEAK' ? [Math.abs(m.z) < 3.6 && 'z<3.6', pool == null && 'no_era_control', poolZ != null && !(Math.sign(poolZ) === Math.sign(m.d) && Math.abs(poolZ) >= 1.96) && 'era_pool', !same(sub.draws) && 'draws', !same(sub.white) && 'white', !same(sub.black) && 'black'].filter(Boolean) : [];
    const fast = rate(games.filter((g) => g.player === id && g.tempo === 'fast'), key, 'me');
    const claim = { feature: k, label: FEATURE_NAMES[k], type: 'דפוס סטטיסטי', status, failed, games: m.me.g, opportunities: m.me.n, selections: m.me.s, rate: round(m.me.r),
      comparison: { group: 'יריבים באותם משחקים', opportunities: m.opp.n, rate: round(m.opp.r) }, diff: round(m.d), ci95: [round(m.d - 1.96 * m.se), round(m.d + 1.96 * m.se)], z: round(m.z, 2),
      era_control: { players: controls.map((c) => c.id), rate: round(pool), z: round(poolZ, 2) }, subsets: sub,
      phase: Object.fromEntries(['opening', 'middlegame', 'endgame'].map((ph) => { const x = paired(list, k + '|' + ph); return [ph, x ? { n: x.me.n, rate: round(x.me.r), opp: round(x.opp.r) } : null]; })),
      material_balance: Object.fromEntries(['ahead', 'level', 'behind'].map((b) => { const x = paired(list, k + '|' + b); return [b, x ? { n: x.me.n, rate: round(x.me.r), opp: round(x.opp.r) } : null]; })),
      fast_games: fast.n ? { opportunities: fast.n, rate: round(fast.r) } : 'לא ידוע',
      evidence: status === 'SUPPORTED' || status === 'WEAK' ? evidence(id, k, m.d) : null };
    claims.push(claim); allClaims.push({ player: id, ...claim, evidence: undefined });
  }
  const structures = {};
  for (const k of ['iqp', 'queens_off', 'opposite_castling']) { const r = (w) => { const v = list.map((g) => g.struct[w][k]).filter((x) => x !== undefined); return { games: v.length, rate: round(v.reduce((a, b) => a + b, 0) / (v.length || 1)) }; }; structures[k] = { player: r('me'), opponent: r('opp') }; }
  const repertoire = {};
  for (const c of ['w', 'b']) { const l = list.filter((g) => g.color === c), m = new Map(); for (const g of l) m.set(g.first, (m.get(g.first) || 0) + 1);
    repertoire[c === 'w' ? 'white' : 'black'] = { games: l.length, top: [...m].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([u, n]) => ({ moves: sanLine(new Chess().fen(), u.split(' ')).join(' '), games: n })) }; }
  const status = ledger.filter((r) => r.player === id).reduce((a, r) => (a[r.status] = (a[r.status] || 0) + 1, a), {});
  const profile = { player: id, scope: 'תיאור מחקרי בלבד; זכויות אימון לא הוכחו', data: { records: status, train_games_main: list.length, years_p10_p90: [lo, hi], median_year: mid, decisions: totals[id] },
    engine_evaluation: 'BLOCKED', thinking_time: 'לא ידוע', claims, structures_at_move_20: structures, conversion: conversion(id), repertoire };
  writeFileSync(`${OUT}profiles/${id}.json`, JSON.stringify(profile, null, 1));
  const pc = (x) => x == null ? '—' : (100 * x).toFixed(1) + '%';
  const by = (s) => claims.filter((c) => c.status === s);
  let md = `# ${id}\n\nתיאור של ${list.length} משחקי אימון (קצב לא ידוע), ${lo}–${hi} (אחוזונים 10–90). אין הערכת מנוע, ואין טענה על כוונה. זכויות אימון לא הוכחו.\n\n`;
  md += `## מאפיינים\n\n| מאפיין | מצב | הזדמנויות | בחירות | שיעור | יריבים | הפרש (רווח 95%) | בקרת תקופה | נכשל ב־ |\n|---|---|---|---|---|---|---|---|---|\n`;
  for (const c of claims) md += `| ${c.label} | ${c.status} | ${c.opportunities} | ${c.selections ?? '—'} | ${pc(c.rate)} | ${pc(c.comparison?.rate)} | ${c.diff == null ? '—' : `${pc(c.diff)} (${pc(c.ci95[0])} עד ${pc(c.ci95[1])})`} | ${pc(c.era_control?.rate)} | ${(c.failed || []).join(', ')} |\n`;
  md += `\n## ראיות\n\n`;
  const shown = [...by('SUPPORTED'), ...by('WEAK').sort((a, b) => Math.abs(b.z) - Math.abs(a.z))].slice(0, 4);
  if (!shown.length) md += 'נתונים לא מספיקים או שאין מאפיין מובחן.\n';
  for (const c of shown) { md += `### ${c.label} (${c.status}, ${c.evidence.direction} מהיריבים)\n\n`;
    for (const [tag, ex] of [...c.evidence.supporting.map((e) => ['תומך', e]), ...c.evidence.counter.map((e) => ['סותר: בחר בכיוון ההפוך', e])])
      md += `- **${tag}** · ${ex.white} – ${ex.black}, ${ex.event}, ${ex.date} · \`${ex.game_id}\` (${ex.file} #${ex.index}) · ${ex.color === 'w' ? 'לבן' : 'שחור'}, ${ex.player_outcome} · מסע ${ex.move_number}: **${ex.move}** · המשך: ${ex.continuation.join(' ') || '—'}\n  - FEN: \`${ex.fen_before}\`\n`;
    md += '\n'; }
  md += `## מבנים (אחרי 20 מסעים)\n\n| מבנה | שחקן | יריבים |\n|---|---|---|\n`;
  for (const [k, v] of Object.entries(structures)) md += `| ${{ iqp: 'רגלי d מבודד', queens_off: 'בלי מלכות', opposite_castling: 'הצרחות נגדיות' }[k]} | ${pc(v.player.rate)} (${v.player.games}) | ${pc(v.opponent.rate)} |\n`;
  const cv = profile.conversion;
  md += `\n## המרת יתרון (תיאורי, מושפע מפער הכוח)\n\nשחקן: ${cv.player.wins}/${cv.player.games}. יריבים: ${cv.opponents.wins}/${cv.opponents.games}.\n\n## רפרטואר (4 חצאי־מסעים ראשונים)\n\n`;
  for (const [c, v] of Object.entries(repertoire)) md += `- **${c === 'white' ? 'לבן' : 'שחור'}** (${v.games}): ${v.top.map((t) => `${t.moves} ×${t.games}`).join(' · ')}\n`;
  writeFileSync(`${OUT}profiles/${id}.md`, md);
  console.log(id, list.length, 'SUP:', by('SUPPORTED').map((c) => c.feature + (c.diff > 0 ? '+' : '-')).join(','), '| WEAK:', by('WEAK').length);
}
writeFileSync(OUT + 'evidence/claims.json', JSON.stringify(allClaims, null, 1));
