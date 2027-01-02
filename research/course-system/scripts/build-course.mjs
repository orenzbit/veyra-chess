// Builds short and long courses from Tal's wins. No person and no language model writes anything.
//   node scripts/build-course.mjs analyze <part> <parts>    (slow: engine work, cached per game)
//   node scripts/build-course.mjs assemble                  (writes work/course-data.json)
// Lesson games are ones the networks never trained on (every 10th game), so the bot's guesses are blind.
// Exams show no bot, so their positions may come from any of Tal's wins.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { createEngine } from '../../../scripts/review-benchmark.mjs';
import { Chess, search, child, clamp } from '../../veyra-research-v2/scripts/lib/engine.mjs';
import { parsePgn, replay } from '../web/pgn.js';
import { rank } from '../web/rerank.js';
import { facts, whyQuestion } from './reasons.mjs';

const CS = new URL('../', import.meta.url).pathname, ROOT = new URL('../../../', import.meta.url).pathname;
const CACHE = CS + 'work/course-cache/';
mkdirSync(CACHE, { recursive: true });
const metrics = await import(ROOT + 'src/review-metrics.ts');

const chunks = readFileSync(ROOT + 'Tal.pgn', 'utf8').split(/(?=\[Event )/).filter((c) => c.trim());
const isTal = (n) => /^Tal\b/.test(n ?? '');
const all = [];
chunks.forEach((text, i) => {
  const g = parsePgn(text)[0];
  if (!g) return;
  const color = isTal(g.headers.White) ? 'w' : isTal(g.headers.Black) ? 'b' : null;
  if (!color || g.headers.Result !== (color === 'w' ? '1-0' : '0-1')) return;
  const { plies, error } = replay(g, Chess);
  if (error || plies.length < 30) return;
  all.push({ i, color, plies, headers: g.headers, mine: plies.filter((p) => p.side === color).length, opp: color === 'w' ? g.headers.Black : g.headers.White });
});

const games = all.filter((g) => g.i % 10 === 0);
const FAMOUS = /Botvinnik|Smyslov|Petrosian|Spassky|Fischer|Larsen|Korchnoi|Keres|Bronstein|Geller|Portisch|Karpov|Kasparov|Polugaevsky|Timman|Hjartarson|Gligoric/;
const taken = new Set();
const take = (filter, n) => {
  const list = games.filter((g) => !taken.has(g.i) && filter(g)).sort((a, b) => FAMOUS.test(b.opp) - FAMOUS.test(a.opp) || a.i - b.i).slice(0, n);
  list.forEach((g) => taken.add(g.i));
  return list;
};
const sicilian = (g) => g.color === 'w' && g.plies[0]?.san === 'e4' && g.plies[1]?.san === 'c5';
const COURSES = [
  ...[1, 2, 3].map((n) => ({ id: 'short-' + n, long: false, games: take((g) => g.mine >= 18 && g.mine <= 28, 1) })),
  { id: 'long-sicilian', long: true, title: 'טל נגד ההגנה הסיציליאנית', games: take((g) => sicilian(g) && g.mine <= 45, 8) },
  { id: 'long-quick', long: true, title: 'ניצחונות קצרים של טל', games: take((g) => g.mine <= 30, 8) },
  { id: 'long-black', long: true, title: 'טל עם הכלים השחורים', games: take((g) => g.color === 'b' && g.mine <= 45, 8) },
];
const lessonGames = COURSES.flatMap((c) => c.games);
const key = (fen) => fen.split(' ').slice(0, 4).join(' ');

/* bot: the same two-stage recipe as the measured one */
const cands = new Map(readFileSync(CS + 'work/tal/full/test.cands', 'utf8').trim().split('\n').map(JSON.parse).map((r) => [key(r.fen), r]));
const judge = JSON.parse(readFileSync(CS + 'models/tal-judge.json', 'utf8'));
async function botMove(fen) {
  const r = cands.get(key(fen));
  if (!r) return null; // a position seen in training: the bot's answer would not be a fair guess
  const white = r.fen.split(' ')[1] === 'w', root = (await search(r.fen, 100000)).uci;
  const top = r.cands.slice(0, 8);
  if (!top.some((c) => c[0] === root)) top.push(r.cands.find((c) => c[0] === root));
  const list = [];
  for (const [uci, p] of top.filter(Boolean)) {
    const c = new Chess(r.fen), m = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    const s = clamp((await child(r.fen, uci, 30000)).score);
    list.push({ uci, p, s: white ? s : -s, root: uci === root, piece: m.piece, cap: !!m.captured, check: c.isCheck() });
  }
  return rank(judge, { ply: r.ply, list })[0];
}

const chance = (white, side) => {
  const cp = side === 'w' ? white : -white;
  return cp >= 90000 ? 100 : cp <= -90000 ? 0 : 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
};
/** Every legal move graded against the move actually played: 2 as good, 1 playable, 0 worse; plus the answer to it. */
async function grades(fen, played, nodes) {
  const side = fen.split(' ')[1], rows = [];
  for (const m of new Chess(fen).moves({ verbose: true })) {
    const uci = m.from + m.to + (m.promotion ?? ''), r = await child(fen, uci, nodes);
    rows.push({ uci, w: chance(r.score, side), reply: r.uci ?? '' });
  }
  const ref = rows.find((r) => r.uci === played).w, best = Math.max(...rows.map((r) => r.w));
  return { ref, best, table: Object.fromEntries(rows.map((r) => [r.uci, [r.w >= ref - 2 ? 2 : r.w >= ref - 10 ? 1 : 0, r.reply]])) };
}

// `old` is a cached result whose engine grades can be kept; only the review classes are computed again.
async function analyzeGame(g, engine, openings, old) {
  // plain objects: the rules library exposes san, captured and promotion as getters, which a spread would drop
  const history = g.plies.map((p) => {
    const m = new Chess(p.fen).move({ from: p.uci.slice(0, 2), to: p.uci.slice(2, 4), promotion: p.uci[4] });
    return { color: m.color, from: m.from, to: m.to, piece: m.piece, captured: m.captured, promotion: m.promotion, flags: m.flags, san: m.san };
  });
  let id = 0;
  const review = await metrics.analyzeGameMoves(history.map((m, k) => ({ ...m, before: g.plies[k].fen })), {
    Chess, openingLines: openings,
    analyzePosition: (fen, afterFen, mover, cachedBefore, alternatives) => engine({ id: 'c' + id++, fen, afterFen, mover: { from: mover.from, to: mover.to, promotion: mover.promotion || null }, cachedBefore, alternatives }),
  });
  const plies = [];
  for (let k = 0; k < g.plies.length; k++) {
    const p = g.plies[k], r = review[k], one = { fen: p.fen, uci: p.uci, san: p.san, cls: r.classification, white: Math.round(r.whiteChanceAfter), sac: !!r.sacrifice };
    const kept = old?.plies[k];
    if (p.side === g.color && kept) Object.assign(one, { mine: true, table: kept.table, doubt: kept.doubt, bot: kept.bot });
    else if (p.side === g.color) {
      const gr = await grades(p.fen, p.uci, 12000);
      Object.assign(one, { mine: true, table: gr.table, doubt: gr.ref < gr.best - 10, bot: await botMove(p.fen) });
    }
    plies.push(one);
  }
  return { v: 2, i: g.i, color: g.color, headers: g.headers, plies };
}

const [mode, part = '0', parts = '1'] = process.argv.slice(2);
if (mode === 'analyze') {
  const engine = await createEngine(ROOT.replace(/\/$/, ''));
  const openings = new Set(JSON.parse(readFileSync(ROOT + 'public/data/openings.json', 'utf8')).map((r) => String(r?.m || '').trim()).filter(Boolean));
  for (let n = Number(part); n < lessonGames.length; n += Number(parts)) {
    const g = lessonGames[n], f = CACHE + g.i + '.json';
    const old = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
    if (old?.v === 2) continue;
    writeFileSync(f, JSON.stringify(await analyzeGame(g, engine, openings, old)));
    console.log('game', g.i, g.opp, g.mine);
  }
} else if (mode === 'assemble') {
  let seed = 20270102;
  const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const asked = new Set();
  // exam positions: Tal found something concrete, the engine agrees, and the position appears nowhere else
  const pool = [];
  for (const g of all) {
    if (taken.has(g.i)) continue;
    for (let k = 16; k < g.plies.length; k++) {
      const p = g.plies[k];
      if (p.side !== g.color || (p.san.includes('x') && g.plies[k - 1].san.includes('x') && g.plies[k - 1].uci.slice(2, 4) === p.uci.slice(2, 4))) continue;
      const f = facts(p.fen, p.uci);
      if (!(f.sacrifice || f.threat || f.wins) || f.mate) continue;
      pool.push({ g, k, p });
    }
  }
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const examGames = new Set();
  let cursor = 0;
  async function exam(n) {
    const out = [];
    while (out.length < n && cursor < pool.length) {
      const { g, p } = pool[cursor++];
      if (examGames.has(g.i) || asked.has(key(p.fen))) continue;
      const gr = await grades(p.fen, p.uci, 30000);
      if (gr.ref < gr.best - 2) continue;
      examGames.add(g.i);
      asked.add(key(p.fen));
      out.push({ fen: p.fen, uci: p.uci, san: p.san, table: gr.table, why: whyQuestion(p.fen, p.uci, random), from: `${g.headers.White} – ${g.headers.Black}, ${g.headers.Date?.slice(0, 4) ?? ''}` });
    }
    return out;
  }
  const out = [];
  for (const [n, c] of COURSES.entries()) {
    const chapters = [];
    for (const g of c.games) {
      const a = JSON.parse(readFileSync(CACHE + g.i + '.json', 'utf8'));
      const plies = a.plies.map((p, k) => {
        if (!p.mine) return p;
        if (asked.has(key(p.fen))) return { ...p, mine: false, seen: true, table: undefined }; // never ask a position twice
        asked.add(key(p.fen));
        const why = p.cls === 'book' ? null : whyQuestion(p.fen, p.uci, random);
        const swing = k >= 2 ? (a.color === 'w' ? 1 : -1) * (p.white - a.plies[k - 2].white) : 0;
        const decisive = ['brilliant', 'great'].includes(p.cls) || p.sac || swing >= 12 || Boolean(why && ['mate', 'wins', 'sacrifice'].includes(why.keys[why.answer]));
        return { ...p, why, decisive };
      });
      const h = a.headers;
      chapters.push({ game: a.i, color: a.color, title: `${h.White} – ${h.Black}`, info: [h.Event, h.Date?.slice(0, 4)].filter(Boolean).join(', '), plies });
    }
    const opp = (g) => (g.color === 'w' ? g.headers.Black : g.headers.White);
    const title = c.title ?? `טל נגד ${opp(c.games[0])}, ${c.games[0].headers.Date?.slice(0, 4) ?? ''}`;
    out.push({ id: c.id, long: c.long, title, chapters, exams: [] });
  }
  // built after every lesson, so that no exam repeats a lesson position from any course
  for (const c of out) {
    // long course: an exam after every two games and a final one; short course: one exam
    const count = c.long ? Math.ceil(c.chapters.length / 2) + 1 : 1;
    for (let e = 0; e < count; e++) c.exams.push(await exam(10));
    console.log(c.id, 'games', c.chapters.length, 'questions', c.chapters.flatMap((x) => x.plies).filter((p) => p.mine).length, 'exams', c.exams.map((e) => e.length).join(','));
  }
  writeFileSync(CS + 'work/course-data.json', JSON.stringify(out));
}
process.exit(0);
