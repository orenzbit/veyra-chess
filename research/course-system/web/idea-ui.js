import { Chessboard, COLOR, INPUT_EVENT_TYPE, BORDER_TYPE } from './cm-chessboard/src/Chessboard.js';
import { Chess } from './chess-compat.js';
import { WASM_B64 } from './engine-wasm.js';
import { makeIdeas, posKey } from './idea-core.js';
import { loadNet } from './net.js';
import { parsePgn, replay } from './pgn.js';

const $ = (id) => document.getElementById(id);
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };

const data = window.IDEA_DATA;
let lessons = [...data.lessons, ...load('veyra-idea-mine', [])];
let done = load('veyra-idea-done', {}); // position key -> 'solved' | 'shown'
const net = await loadNet(bytes(window.NET_WASM), bytes(window.NET_BIN));
const wasm = await window.WasmEngine.load(bytes(WASM_B64).buffer);
const sq = (n) => 'abcdefgh'[n % 8] + (8 - Math.floor(n / 8));
const search = (fen, nodeLimit) => { const r = wasm.search(fen, { maxDepth: 30, nodeLimit, timeMs: 0, quiesce: true }), m = r.move;
  return { score: r.score, uci: m && m.from >= 0 ? sq(m.from) + sq(m.to) + (m.promotion ? String(m.promotion).toLowerCase()[0] : '') : null }; };
const ideas = makeIdeas({ Chess, net, search });

const board = new Chessboard($('board'), { position: lessons[0]?.fen ?? 'start', assetsUrl: './cm-chessboard/', style: { borderType: BORDER_TYPE.none, pieces: { file: 'pieces/standard.svg' }, animationDuration: 250 } });
let cur, step = 0, fen, misses = 0, busy = false, turn = 0;
// One board change at a time, or a turn request can be dropped.
let chain = Promise.resolve();
const onBoard = (f) => (chain = chain.then(f).catch((e) => console.error(e)));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function say(...lines) {
  $('say').textContent = '';
  for (const [text, cls] of lines.filter(Boolean)) {
    const p = document.createElement('p'); if (cls) p.className = cls;
    for (const part of text.split(/((?:O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?)[+#]?)/)) {
      if (/[a-h][1-8]|O-O/.test(part)) { const b = document.createElement('bdi'); b.textContent = part; p.append(b); } else p.append(part);
    }
    $('say').append(p);
  }
}
const apply = (from, move) => ideas.play(from, move).after;
function listen() { board.disableMoveInput(); board.enableMoveInput(onInput, cur.side === 'w' ? COLOR.white : COLOR.black); }
function refresh() {
  $('pick').textContent = '';
  lessons.forEach((l, i) => $('pick').append(new Option(`${done[l.key] ? '✓ ' : ''}${i + 1}. ${l.title}`, i)));
  if (cur) $('pick').value = String(lessons.indexOf(cur));
}
function open(lesson) {
  turn++; busy = false; cur = lesson; step = 0; misses = 0; fen = cur.fen; $('show').hidden = true;
  board.disableMoveInput();
  onBoard(() => board.setOrientation(cur.side === 'w' ? COLOR.white : COLOR.black));
  onBoard(() => board.setPosition(fen, true));
  const left = lessons.filter((l) => !done[l.key]).length;
  $('head').textContent = `${cur.title} · נשארו ${left} חדשות`;
  say([done[cur.key] ? 'חזרה: כבר ראית את העמדה הזאת.' : 'מה הרעיון? שחק את ההמשך.'], [`${cur.side === 'w' ? 'הלבן' : 'השחור'} בתור. ${cur.moves === 1 ? 'מסע אחד שלך.' : `${cur.moves} מסעים שלך.`}`]);
  refresh(); listen();
}
function nextLesson() {
  const fresh = lessons.filter((l) => !done[l.key] && l !== cur);
  if (fresh.length) return open(fresh.find((l) => l.kind === 'mistake') ?? fresh[0]);
  say(['נגמרו העמדות החדשות.'], ['אפשר להוסיף משחקים, או לבחור עמדה מסומנת ✓ לחזרה.']);
  board.disableMoveInput();
}
// Plays the learner's move on the line, then the opponent's answer.
async function advance(revealed) {
  const mine = turn, move = cur.line[step];
  busy = true; board.disableMoveInput();
  fen = apply(fen, move.u); step++;
  await onBoard(() => board.setPosition(fen, true));
  if (mine !== turn) return;
  if (step >= cur.line.length) {
    if (!done[cur.key]) done[cur.key] = revealed || misses ? 'shown' : 'solved';
    save('veyra-idea-done', done); $('show').hidden = true;
    say([`${revealed ? 'זה המסע' : 'נכון'}: ${move.san}. ${move.note}`, revealed ? '' : 'ok'], [`למה: ${cur.why}`], [`לפי הרשת, כך טל כנראה היה משחק. אצלך היה ${cur.played.san}. ${cur.played.note}`]);
    busy = false; refresh(); return;
  }
  say([`${revealed ? 'זה המסע' : 'נכון'}: ${move.san}. ${move.note}`, revealed ? '' : 'ok'], ['היריב עונה...']);
  await wait(600); if (mine !== turn) return;
  const reply = cur.line[step]; fen = apply(fen, reply.u); step++;
  await onBoard(() => board.setPosition(fen, true));
  if (mine !== turn) return;
  say([`היריב: ${reply.san}. ${reply.note}`], ['המשך את השורה.']);
  busy = false; misses = 0; listen();
}
async function wrong(u, after) {
  const mine = turn;
  busy = true; board.disableMoveInput(); misses++;
  await onBoard(() => board.setPosition(after, true));
  say(['בודק את התשובה של היריב...']); await wait(30);
  const c = await ideas.counter(fen, u, cur.line[step].u);
  if (mine !== turn) return;
  if (c.kind === 'worse' && c.reply) await onBoard(() => board.setPosition(c.reply.after, true));
  say([c.kind === 'mate-for-you' ? 'גם זה מט. מצוין.' : 'לא זה.', c.kind === 'mate-for-you' ? 'ok' : 'no'], [c.text ?? ''], ['נסה שוב.']);
  await wait(c.kind === 'worse' ? 1600 : 300);
  if (mine !== turn) return;
  await onBoard(() => board.setPosition(fen, true));
  $('show').hidden = misses < 2; busy = false; listen();
}
function onInput(event) {
  if (event.type === INPUT_EVENT_TYPE.moveInputStarted) return !busy;
  if (event.type !== INPUT_EVENT_TYPE.validateMoveInput) return true;
  const probe = new Chess(fen), moving = probe.get(event.squareFrom), want = cur.line[step].u;
  const last = moving?.type === 'p' && /[18]$/.test(event.squareTo);
  const promotion = last ? (want.startsWith(event.squareFrom + event.squareTo) && want[4]) || 'q' : undefined;
  try { if (!probe.move({ from: event.squareFrom, to: event.squareTo, promotion })) return false; } catch { return false; }
  const u = event.squareFrom + event.squareTo + (promotion ?? '');
  busy = true;
  setTimeout(() => (u === want ? advance(false) : wrong(u, probe.fen())), 0);
  return true;
}
$('next').onclick = nextLesson;
$('again').onclick = () => cur && open(cur);
$('show').onclick = () => { if (!busy) advance(true); };
$('pick').onchange = () => open(lessons[+$('pick').value]);
$('file').onchange = async () => { const f = $('file').files[0]; if (f) $('pgn').value = await f.text(); };
$('build').onclick = async () => {
  const games = parsePgn($('pgn').value).slice(0, 10), name = $('name').value.trim().toLowerCase();
  if (!games.length || !name) { $('msg').textContent = 'צריך PGN ושם משתמש.'; return; }
  $('build').disabled = true;
  const seen = new Set(lessons.map((l) => l.key)); let added = 0, mineGames = 0;
  for (const [n, game] of games.entries()) {
    const side = game.headers.White?.toLowerCase() === name ? 'w' : game.headers.Black?.toLowerCase() === name ? 'b' : null;
    if (!side) continue;
    mineGames++; $('msg').textContent = `משחק ${n + 1} מתוך ${games.length}...`; await wait(30);
    const { plies, error } = replay(game, Chess); if (error) continue;
    const found = await ideas.fromGame(plies, side, seen);
    for (const l of found) lessons.push({ ...l, title: `מול ${side === 'w' ? game.headers.Black : game.headers.White}, ${game.headers.Date ?? ''}` });
    added += found.length;
  }
  const stored = save('veyra-idea-mine', lessons.slice(data.lessons.length));
  $('msg').textContent = mineGames ? `נוספו ${added} שיעורים מ־${mineGames} משחקים.${stored ? '' : ' הדפדפן לא שומר אותם.'}` : 'השם לא מופיע באף משחק.';
  $('build').disabled = false; refresh();
};
window.veyraIdea = { get state() { return { cur, step, busy, fen, done }; } };
nextLesson();
