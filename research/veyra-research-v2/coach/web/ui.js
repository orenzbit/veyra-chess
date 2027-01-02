import { Chessboard, COLOR, INPUT_EVENT_TYPE, BORDER_TYPE } from './cm-chessboard/src/Chessboard.js';
import { Chess } from './chess-compat.js';
import { WASM_B64 } from './engine-wasm.js';
import { makeExplainer } from './explain.js';

const $ = (id) => document.getElementById(id);
const LIVE_NODES = 300000;
// The single-file build puts the lessons on the page; the folder build fetches them.
const { lessons } = window.LESSONS ?? (await (await fetch('./lessons.json')).json());
const board = new Chessboard($('board'), { position: lessons[0].fen, assetsUrl: './cm-chessboard/', style: { borderType: BORDER_TYPE.none, cssClass: 'default', pieces: { file: 'pieces/standard.svg' }, animationDuration: 220 } });
let cur, mode = 'bad', i = 0, busy = false, explain = null;

// The board drops a turn request while another turn is running, so board changes go through one chain.
let chain = Promise.resolve();
const onBoard = (change) => (chain = chain.then(change).catch((e) => console.error(e)));

async function explainer() {
  if (explain) return explain;
  const bytes = Uint8Array.from(atob(WASM_B64), (c) => c.charCodeAt(0));
  const engine = await window.WasmEngine.load(bytes.buffer);
  const sq = (n) => 'abcdefgh'[n % 8] + (8 - Math.floor(n / 8));
  const search = (fen) => { const r = engine.search(fen, { maxDepth: 30, nodeLimit: LIVE_NODES, timeMs: 0, quiesce: true }); const m = r.move;
    return { score: r.score, uci: m && m.from >= 0 && m.to >= 0 ? sq(m.from) + sq(m.to) + (m.promotion ? String(m.promotion).toLowerCase()[0] : '') : null }; };
  return (explain = makeExplainer({ Chess, search }));
}
// Text with chess notation kept left-to-right inside Hebrew.
function put(el, lines) {
  el.textContent = '';
  for (const line of lines) {
    const p = document.createElement('p');
    for (const part of line.split(/((?:O-O-O|O-O|[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?|FEN)[+#]?)/)) {
      if (/[a-h][1-8]|O-O/.test(part)) { const b = document.createElement('bdi'); b.className = 'san'; b.textContent = part; p.append(b); } else p.append(part);
    }
    el.append(p);
  }
}
function arrows(list) {
  const white = cur.side === 'w';
  const pt = (s) => { const f = s.charCodeAt(0) - 97, r = +s[1]; return white ? [f + 0.5, 8.5 - r] : [7.5 - f, r - 0.5]; };
  $('arrows').innerHTML = list.filter((a) => a && a.from).map(({ from, to, color }) => {
    const [x1, y1] = pt(from), [x2, y2] = pt(to), a = Math.atan2(y2 - y1, x2 - x1), ex = x2 - 0.3 * Math.cos(a), ey = y2 - 0.3 * Math.sin(a);
    const head = [[x2, y2], [ex + 0.22 * Math.sin(a), ey - 0.22 * Math.cos(a)], [ex - 0.22 * Math.sin(a), ey + 0.22 * Math.cos(a)]].map((p) => p.join(',')).join(' ');
    return `<g style="opacity:.82" fill="var(--${color})" stroke="var(--${color})"><line x1="${x1}" y1="${y1}" x2="${ex}" y2="${ey}" stroke-width=".15" stroke-linecap="round"/><polygon points="${head}" stroke="none"/></g>`;
  }).join('');
}
function render(animate = true) {
  const steps = mode === 'good' ? cur.good : cur.bad, start = i === 0 || mode === 'try';
  const shown = start ? cur.fen : steps[i - 1].fen;
  onBoard(() => board.setPosition(shown, animate));
  const tag = (m, color) => m && { from: m.from, to: m.to, color };
  if (mode === 'try') arrows([]);
  else if (start) arrows([cur.verdict === 'best' ? null : tag(cur.played, 'bad'), tag(cur.best, 'good'), tag(cur.threat, 'warn')]);
  else arrows([tag(steps[i - 1], mode === 'good' ? 'good' : 'bad'), i < steps.length ? null : null]);
  put($('step'), mode === 'try' ? ['שחק מסע על הלוח. המנוע יסביר אותו.'] : start ? [`${cur.side === 'w' ? 'הלבן' : 'השחור'} בתור. לחץ "המסע הבא".`] : [`${i} מתוך ${steps.length}. ${steps[i - 1].text}`]);
  $('prev').disabled = start; $('next').disabled = mode === 'try' || i >= steps.length;
  for (const [id, m] of [['tabBad', 'bad'], ['tabGood', 'good'], ['tabTry', 'try']]) $(id).setAttribute('aria-pressed', String(mode === m));
}
function setMode(m) {
  if (busy) return;
  board.disableMoveInput(); mode = m; i = 0; render(false);
  if (m === 'try') board.enableMoveInput(onInput, cur.side === 'w' ? COLOR.white : COLOR.black);
}
function open(lesson) {
  board.disableMoveInput(); cur = lesson;
  const color = cur.side === 'w' ? COLOR.white : COLOR.black;
  onBoard(() => board.setOrientation(color));
  put($('summary'), cur.summary || ['שחק מסע כדי לקבל הסבר.']);
  setMode(cur.bad ? 'bad' : 'try');
}
function onInput(event) {
  if (event.type === INPUT_EVENT_TYPE.moveInputStarted) return !busy;
  if (event.type !== INPUT_EVENT_TYPE.validateMoveInput) return true;
  const probe = new Chess(cur.fen), moving = probe.get(event.squareFrom);
  // The rules library rejects a promotion field on ordinary moves and throws on illegal ones.
  const promotion = moving?.type === 'p' && /[18]$/.test(event.squareTo) ? 'q' : undefined;
  try { if (!probe.move({ from: event.squareFrom, to: event.squareTo, promotion })) return false; } catch { return false; }
  setTimeout(() => judge(event.squareFrom + event.squareTo + (promotion ?? ''), probe.fen()), 0);
  return true;
}
async function judge(u, after) {
  busy = true; board.disableMoveInput(); onBoard(() => board.setPosition(after, true));
  put($('summary'), ['המנוע מנתח את המסע, כמה שניות.']);
  try {
    const run = await explainer(), r = await run(cur.fen, u);
    const title = cur.title, id = cur.id; cur = { ...r, title, id };
    put($('summary'), cur.summary); busy = false; setMode('bad');
  } catch (e) { busy = false; put($('summary'), ['הניתוח החי לא עובד בדפדפן הזה. השיעורים המוכנים עובדים.']); console.error(e); setMode('try'); }
}
lessons.forEach((l, n) => $('pick').add(new Option(`${n + 1}. ${l.title}`, n)));
$('pick').onchange = () => { if (!busy) open(lessons[+$('pick').value]); };
$('tabBad').onclick = () => setMode(cur.bad ? 'bad' : 'try');
$('tabGood').onclick = () => setMode(cur.good ? 'good' : 'try');
// "Try" always starts from the lesson position.
$('tabTry').onclick = () => setMode('try');
$('next').onclick = () => { i++; render(); };
$('prev').onclick = () => { i--; render(); };
$('load').onclick = () => {
  if (busy) return;
  const fen = $('fen').value.trim();
  try { const c = new Chess(fen); if (fen.split(/\s+/).length < 4) throw new Error('short'); open({ fen: c.fen(), side: c.fen().split(' ')[1], id: 'own' }); $('fenMsg').textContent = 'נטען. שחק מסע.'; }
  catch { $('fenMsg').textContent = 'ה־FEN לא תקין.'; }
};
open(lessons[0]);
