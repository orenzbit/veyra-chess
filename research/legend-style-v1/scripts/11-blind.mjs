// Blind review package: positions from HOLDOUT games only. The historical move goes to vault/ and is never printed.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { OUT, ROOT, PLAYERS, sha } from './common.mjs';
import { fromFen, toFen, make, legal, inCheck } from './board.mjs';
import { uci, parseUci } from './tactics.mjs';
const L = JSON.parse(readFileSync(OUT + 'work/ledger.json'));
const games = Object.fromEntries(PLAYERS.map((p) => [p.id, JSON.parse(readFileSync(`${OUT}work/${p.id}.parsed.json`))]));
const key = (fen) => fen.split(' ').slice(0, 4).join(' ');
function* walk(r) {
  const g = games[r.player][r.index]; let s = fromFen(g.startFen), prev = null;
  for (const [ply, u] of g.uci.entries()) { const m = parseUci(s, u); if (!m) return; yield { s, m, ply, prev, u }; prev = m; s = make(s, m); }
}
// Every position already visible to training or to the shipped bot profiles is excluded.
const seen = new Set();
for (const r of L) if (r.status !== 'holdout' && r.game_id) for (const x of walk(r)) seen.add(key(toFen(x.s)));
let exposed = 0;
for (const p of PLAYERS) { const b = JSON.parse(readFileSync(`${ROOT}public/data/bots/${p.id}.json`)); for (const h of b.holdoutPositions || []) { seen.add(key(h.fen)); exposed++; } }
const pos = [], ans = [], counts = {};
for (const p of PLAYERS) {
  const cand = [];
  for (const r of L) {
    if (r.player !== p.id || r.status !== 'holdout' || r.tempo === 'fast' || r.tempo === 'simul') continue;
    const mine = [];
    for (const x of walk(r)) {
      if (x.s.turn !== r.color || x.ply < 16 || inCheck(x.s)) continue;
      const lm = legal(x.s); if (lm.length < 2) continue;
      if (x.prev?.cap && lm.some((m) => m.to === x.prev.to && m.cap)) continue;
      const fen = toFen(x.s); if (seen.has(key(fen))) continue;
      mine.push({ fen, u: x.u, ply: x.ply, r, h: sha(p.id + r.game_id + x.ply) });
    }
    cand.push(...mine.sort((a, b) => a.h.localeCompare(b.h)).slice(0, 12));
  }
  const pick = cand.sort((a, b) => a.h.localeCompare(b.h)).filter((c) => !seen.has(key(c.fen)) && seen.add(key(c.fen))).slice(0, 400);
  counts[p.id] = { positions: pick.length, games: new Set(pick.map((c) => c.r.game_id)).size };
  for (const c of pick) {
    const id = `${p.id}-${c.h.slice(0, 10)}`;
    pos.push({ id, player: p.id, fen: c.fen });
    ans.push({ id, move: c.u, game_id: c.r.game_id, file: c.r.file, index: c.r.index, ply: c.ply });
  }
}
mkdirSync(OUT + 'blind-review/vault', { recursive: true });
const jl = (a) => a.map((x) => JSON.stringify(x)).join('\n') + '\n';
writeFileSync(OUT + 'blind-review/positions.jsonl', jl(pos)); writeFileSync(OUT + 'blind-review/vault/answers.jsonl', jl(ans));
const manifest = { status: 'NOT_RUN', total: pos.length, per_player: counts, exposed_profile_positions_excluded: exposed, positions_sha256: sha(jl(pos)), answers_sha256: sha(jl(ans)) };
writeFileSync(OUT + 'blind-review/manifest.json', JSON.stringify(manifest, null, 1));
writeFileSync(OUT + 'blind-review/README.md', `# חבילת ביקורת עיוורת (ל־Codex) — לא הורצה

1. פותחים רק \`positions.jsonl\`. את \`vault/\` פותחים אחרי שכל שלוש הזרועות נתנו תשובות והן נשמרו.
2. זרועות, מדדים וספי הצלחה: ראו "מבחן עיוור" ב־\`../bot-policy.md\`. אין לשנות אחרי תוצאה.
3. לפני הרצה בודקים את ה־sha256 מול \`manifest.json\`.

## מה יש כאן
- ${pos.length} עמדות ממשחקי holdout בלבד, לא מהירים ולא סימולטנים. בלי מסעים 1–8, בלי שח, בלי הכאה חוזרת ובלי מסע יחיד.
- הוחרגה כל עמדה שמופיעה במשחק שאינו holdout, וכן ${exposed} העמדות שכבר חשופות בפרופילי הבוט.
- עד 12 עמדות למשחק ועד 400 לשחקן.

## מגבלות
- ה־holdout הקיים לא נקי לגמרי: סקריפט הבנייה בריפו קורא את כל המשחקים, והפרופילים פרסמו עמדות ממנו. לבדיקה נקייה באמת צריך משחקים ממקור חדש שאף שלב לא ראה.
- 400 עמדות לשחקן לא מספיקות להכריע על הפרש של 2 נקודות אחוז ב־top-1 (רווח 95% הוא בערך ±4). אפשר להכריע רק במאוחד על כל השחקנים, או על הפרשים גדולים.
- \`vault/\` נמצא באותה חבילה. העיוורון תלוי במשמעת של מי שמריץ.
`);
console.log(JSON.stringify(manifest));
