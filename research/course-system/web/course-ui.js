import { Chessboard, COLOR, INPUT_EVENT_TYPE, BORDER_TYPE } from './cm-chessboard/src/Chessboard.js';
import { Chess } from './chess-compat.js';
import { moveClassBadgeHtml, moveClassLabel } from './move-class-style.ts';
import { managedBoard } from './board-controller.ts';

// the site's board adapter: one movement per move, and dots on the legal squares
const Board = managedBoard(Chessboard);
window.ChessLib = { Chess };

const { courses, reasons } = JSON.parse(document.getElementById('data').textContent);
const STORE = 'veyra-course-tal-v1';
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE)) ?? {}; } catch { /* the page works without storage */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* same */ } };

const main = document.getElementById('main');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const el = (tag, cls, ...kids) => { const n = document.createElement(tag); if (cls) n.className = cls; n.append(...kids.filter((k) => k !== null && k !== undefined)); return n; };
const btn = (text, onclick, cls = 'btn') => { const b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; return b; };
const bdi = (text) => el('bdi', '', text);
const pts = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const apply = (fen, u) => { const c = new Chess(fen), m = c.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] }); return { fen: c.fen(), san: m.san }; };
const badge = (cls) => { const s = el('span'); s.innerHTML = moveClassBadgeHtml(cls, { size: 22 }); return s.firstChild; };

/* ---------- lists ---------- */
const items = (c) => {
  const out = [];
  c.chapters.forEach((ch, i) => {
    out.push({ id: `${c.id}:g${ch.game}`, type: 'game', ch, title: ch.title, sub: ch.info });
    if (c.long && (i % 2 === 1 || i === c.chapters.length - 1)) { const e = Math.floor(i / 2); out.push({ id: `${c.id}:e${e}`, type: 'exam', exam: c.exams[e], title: `מבחן ${e + 1}`, sub: `${c.exams[e].length} עמדות חדשות` }); }
  });
  const last = c.exams.length - 1;
  out.push({ id: `${c.id}:e${last}`, type: 'exam', exam: c.exams[last], title: c.long ? 'מבחן מסכם' : 'מבחן', sub: `${c.exams[last].length} עמדות חדשות` });
  return out.filter((x) => x.type === 'game' || x.exam.length);
};
const passMark = (n) => Math.ceil(n * 0.8);
const done = (it) => (it.type === 'game' ? Boolean(saved[it.id]?.done) : (saved[it.id]?.best ?? 0) >= passMark(it.exam.length));

function home() {
  leave();
  where = null;
  const cards = el('div', 'cards');
  for (const c of courses) {
    const list = items(c), finished = list.filter(done).length;
    const questions = c.chapters.reduce((n, ch) => n + ch.plies.filter((p) => p.mine).length, 0);
    const bar = el('div', 'course-bar', el('i'));
    bar.firstChild.style.width = `${(100 * finished) / list.length}%`;
    const exams = list.filter((x) => x.type === 'exam').length;
    const card = el('article', 'panel', el('span', 'chip', c.long ? 'קורס ארוך' : 'קורס קצר'), el('h2', '', c.title),
      el('p', 'muted', `${c.chapters.length === 1 ? 'משחק אחד' : `${c.chapters.length} משחקים`} · ${questions} ניחושים · ${exams === 1 ? 'מבחן אחד' : `${exams} מבחנים`}`),
      bar, btn(finished ? 'המשך' : 'התחל', () => coursePage(c), 'btn primary'));
    card.dataset.course = c.id;
    cards.append(card);
  }
  show('home', el('h1', '', 'הקורסים של טל'), el('p', 'muted', 'בכל תור של טל אתה מנחש את המהלך, ואז למה הוא שיחק אותו.'), cards);
}

function coursePage(c) {
  leave();
  where = { c: c.id };
  const list = el('div', 'list');
  for (const [n, it] of items(c).entries()) {
    const s = saved[it.id];
    const state = done(it) ? '✓' : it.type === 'game' && s?.i ? 'באמצע' : s?.best !== undefined ? `${s.best}/${it.exam.length}` : '';
    const b = btn('', () => (it.type === 'game' ? playGame(c, it) : playExam(c, it)));
    b.append(el('span', '', `${n + 1}. ${it.title}`, el('span', 'muted', ` · ${it.sub}`)), el('span', '', state));
    b.dataset.item = it.id;
    list.append(b);
  }
  show(c.id, el('h1', '', c.title), el('p', 'muted', c.long ? 'קורס ארוך. אפשר לעצור ולחזור מאותו מקום.' : 'קורס קצר: משחק אחד ומבחן.'), list);
}

/* ---------- the board screen ---------- */
let V = null; // the open board screen
let where = null; // what is on screen, so that an updated page can reopen it
const places = new Map();
let listed = null; // which list is on screen
function show(list, ...nodes) { main.replaceChildren(...nodes); listed = list; scrollTo(0, places.get(list) ?? 0); }
function leave() { if (listed) { places.set(listed, scrollY); listed = null; } if (V) { V.dead = true; V.board.destroy(); V = null; } }

function screen(title, orientation, position) {
  leave();
  const boardEl = el('div'); boardEl.id = 'board';
  const marks = el('div'); marks.id = 'marks';
  const bar = el('div', `eval off${orientation === 'b' ? ' flip' : ''}`, el('i'));
  const head = el('p', 'muted'), say = el('div', 'say'), options = el('div', 'options'), actions = el('div', 'actions'), back = el('div', 'actions'), moves = el('div', 'moves');
  say.setAttribute('aria-live', 'polite');
  main.replaceChildren(el('h1', '', title), head, el('div', 'lesson',
    el('div', 'board-row', el('div', 'square-board', boardEl, marks), bar),
    el('div', 'side', el('section', 'panel', say, options, actions, back), moves)));
  const board = new Board(boardEl, { position, orientation: orientation === 'b' ? COLOR.black : COLOR.white, assetsUrl: './cm-chessboard/', style: { borderType: BORDER_TYPE.none, pieces: { file: 'pieces/standard.svg' }, animationDuration: 250 } });
  const v = { board, marks, bar, head, say, options, actions, back, moves, orientation, dead: false, chain: Promise.resolve() };
  // one board change at a time, or a request can be dropped
  v.set = (fen, animate = true) => (v.chain = v.chain.then(() => !v.dead && board.setPosition(fen, animate)).catch((e) => console.error(e)));
  v.turn = async (color) => { await v.chain; if (v.dead) return; v.orientation = color; bar.classList.toggle('flip', color === 'b'); await (v.chain = board.setOrientation(color === 'b' ? COLOR.black : COLOR.white)); };
  V = v;
  scrollTo(0, 0);
  return v;
}
function square(v, name, cls) {
  const f = name.charCodeAt(0) - 97, r = Number(name[1]) - 1, white = v.orientation === 'w';
  const n = el('div', cls);
  n.style.left = `${(white ? f : 7 - f) * 12.5}%`;
  n.style.top = `${(white ? 7 - r : r) * 12.5}%`;
  v.marks.append(n);
  return n;
}
function showMove(v, uci, cls) {
  v.marks.replaceChildren();
  square(v, uci.slice(0, 2), 'hl');
  square(v, uci.slice(2, 4), 'hl');
  if (cls) square(v, uci.slice(2, 4), 'move-class-square').append(badge(cls));
}
const setEval = (v, white) => { v.bar.classList.toggle('off', white === null); if (white !== null) v.bar.firstChild.style.height = `${white}%`; };
const line = (v, cls, ...parts) => v.say.append(el('p', `line ${cls}`, ...parts));
const clear = (v) => { v.say.replaceChildren(); v.options.replaceChildren(); v.actions.replaceChildren(); };

function listen(v, fen, table, onMove) {
  const side = fen.split(' ')[1];
  v.board.disableMoveInput();
  v.board.enableMoveInput((event) => {
    if (event.type === INPUT_EVENT_TYPE.moveInputStarted) return Object.keys(table).some((u) => u.startsWith(event.squareFrom));
    if (event.type !== INPUT_EVENT_TYPE.validateMoveInput) return true;
    const key = event.squareFrom + event.squareTo;
    const u = table[key] ? key : table[key + 'q'] ? key + 'q' : null;
    if (!u) return false;
    v.board.disableMoveInput();
    v.chain = v.chain.then(() => wait(60));
    setTimeout(() => { if (!v.dead) onMove(u); }, 0);
    return true;
  }, side === 'w' ? COLOR.white : COLOR.black);
}
/** The learner picks Tal's promotion piece by picking his square. */
const asTal = (u, tal) => (u.slice(0, 4) === tal.slice(0, 4) && tal[4] ? tal : u);
// shows the learner's wrong move and the engine's answer to it
async function answerTo(v, fen, u, reply) {
  const mine = apply(fen, u);
  await v.set(mine.fen);
  showMove(v, u);
  if (!reply) return null;
  await wait(600); if (v.dead) return null;
  const r = apply(mine.fen, reply);
  await v.set(r.fen);
  showMove(v, reply);
  return r.san;
}

/* ---------- a lesson game ---------- */
function playGame(c, it) {
  const ch = it.ch, v = screen(ch.title, ch.color, ch.plies[Math.min(saved[it.id]?.done ? 0 : saved[it.id]?.i ?? 0, ch.plies.length - 1)].fen), plies = ch.plies;
  where = { c: c.id, it: it.id };
  const fresh = () => ({ i: 0, score: 0, max: 0, asked: 0, first: 0, whyN: 0, whyOk: 0, botN: 0, botHit: 0, youOnBot: 0, skipBook: false });
  let s = saved[it.id] && !saved[it.id].done ? { ...fresh(), ...saved[it.id] } : fresh();
  const store = () => { saved[it.id] = { ...s, done: s.done || false, ever: saved[it.id]?.ever || s.done || false }; save(); };
  let resume = null, phase = 'auto';

  function chips() {
    v.moves.replaceChildren();
    plies.slice(0, phase === 'shown' ? s.i + 1 : s.i).forEach((p, k) => {
      const white = p.fen.split(' ')[1] === 'w', no = p.fen.split(' ')[5];
      const b = btn('', () => look(k), '');
      b.append(`${white ? `${no}.` : k === 0 ? `${no}…` : ''}${p.san}`, badge(p.cls));
      b.title = moveClassLabel(p.cls);
      b.style.setProperty('--mcb-size', '16px');
      b.lastChild.style.setProperty('--mcb-size', '16px');
      v.moves.append(b);
    });
    v.moves.scrollTop = v.moves.scrollHeight;
  }
  // look back at an earlier move; the question on screen waits
  function look(k) {
    if (phase === 'auto' || !resume) return;
    const p = plies[k];
    v.board.disableMoveInput();
    v.set(apply(p.fen, p.uci).fen, false);
    showMove(v, p.uci, p.cls);
    v.actions.hidden = v.options.hidden = true;
    v.back.replaceChildren(btn('חזרה למהלך הנוכחי', () => { v.back.replaceChildren(); v.actions.hidden = v.options.hidden = false; resume?.(); }));
    [...v.moves.children].forEach((b, n) => b.setAttribute('aria-current', String(n === k)));
  }
  const head = () => { v.head.textContent = `מהלך ${Math.min(s.i + 1, plies.length)} מתוך ${plies.length} · ניקוד ${pts(s.score)} מתוך ${pts(s.max)} · אתה ${ch.color === 'w' ? 'הלבן' : 'השחור'} (טל)`; };
  const lastMove = () => {
    if (!s.i) return;
    const p = plies[s.i - 1];
    showMove(v, p.uci, p.cls);
    setEval(v, p.white);
    if (!p.mine) line(v, 'muted', 'היריב שיחק ', bdi(p.san), badge(p.cls), moveClassLabel(p.cls));
  };

  async function step() {
    if (v.dead) return;
    v.back.replaceChildren(); v.actions.hidden = v.options.hidden = false;
    head(); chips();
    if (s.i >= plies.length) return summary();
    const p = plies[s.i];
    if (p.mine && !(s.skipBook && p.cls === 'book')) return ask(p);
    phase = 'auto'; resume = null;
    clear(v);
    await v.set(p.fen, false);
    line(v, 'muted', p.seen ? 'כבר ניחשת את העמדה הזאת. טל: ' : p.mine ? 'פתיחה. טל: ' : 'היריב: ', bdi(p.san));
    await wait(450); if (v.dead) return;
    await v.set(apply(p.fen, p.uci).fen);
    showMove(v, p.uci, p.cls); setEval(v, p.white);
    await wait(500); if (v.dead) return;
    s.i++; store(); step();
  }

  function ask(p) {
    let tries = 0, hinted = false;
    phase = 'ask';
    clear(v);
    v.set(p.fen, false);
    v.marks.replaceChildren();
    lastMove();
    line(v, '', 'תורך. מה טל שיחק כאן?');
    const controls = () => {
      v.actions.replaceChildren(btn('רמז', () => { hinted = true; v.marks.querySelector('.hint')?.remove(); square(v, p.uci.slice(0, 2), 'hl hint'); }),
        btn('תראה לי', () => reveal(p, 'gave')),
        p.cls === 'book' ? btn('דלג על הפתיחה', () => { s.skipBook = true; v.board.disableMoveInput(); step(); }) : null);
    };
    const open = () => { phase = 'ask'; v.set(p.fen); controls(); listen(v, p.fen, p.table, guess); };
    resume = () => { v.set(p.fen, false); v.marks.replaceChildren(); if (hinted) square(v, p.uci.slice(0, 2), 'hl hint'); listen(v, p.fen, p.table, guess); };
    async function guess(raw) {
      const u = asTal(raw, p.uci), [grade, reply] = p.table[raw] ?? p.table[u];
      if (u === p.uci) return reveal(p, tries || hinted ? 'later' : 'exact');
      if (grade === 2) return reveal(p, tries || hinted ? 'alsoLater' : 'also');
      tries++;
      phase = 'wrong'; resume = null;
      clear(v);
      const san = await answerTo(v, p.fen, raw, reply);
      if (v.dead) return;
      line(v, 'no', grade === 1 ? 'מהלך סביר, אבל לא זה.' : 'לא הפעם.');
      if (san) line(v, '', 'היריב היה עונה ', bdi(san));
      resume = null;
      v.actions.replaceChildren(tries < 2
        ? btn('נסה שוב', () => { clear(v); v.marks.replaceChildren(); line(v, '', 'נסה מהלך אחר.'); open(); }, 'btn primary')
        : btn('הראה את המהלך של טל', () => reveal(p, 'gave'), 'btn primary'));
    }
    open();
  }

  async function reveal(p, how) {
    const w = p.decisive ? 3 : 1;
    const got = { exact: w, later: w / 2, also: w / 2, alsoLater: w / 4, gave: 0 }[how];
    phase = 'shown';
    v.board.disableMoveInput();
    resume = null;
    clear(v);
    if (how === 'also' || how === 'alsoLater') { line(v, 'ok', 'גם המהלך שלך טוב. עכשיו המסע של טל.'); await wait(900); if (v.dead) return; v.say.replaceChildren(); }
    await v.set(apply(p.fen, p.uci).fen);
    if (v.dead) return;
    showMove(v, p.uci, p.cls); setEval(v, p.white);
    s.score += got; s.max += w; s.asked++;
    if (how === 'exact') s.first++;
    if (p.bot) { s.botN++; if (p.bot === p.uci) s.botHit++; if (how === 'exact') s.youOnBot++; }
    head(); chips();
    const text = { exact: 'בדיוק! טל שיחק ', later: 'נכון. טל שיחק ', also: 'גם המהלך שלך טוב. טל בחר ', alsoLater: 'גם המהלך שלך טוב. טל בחר ', gave: 'טל שיחק ' }[how];
    line(v, how === 'gave' ? '' : 'ok', text, bdi(p.san), badge(p.cls), moveClassLabel(p.cls));
    line(v, 'muted', `${p.decisive ? 'רגע מכריע · ' : ''}+${pts(got)} מתוך ${w}`);
    if (p.doubt) line(v, 'muted', 'המנוע שלנו מעדיף אחרת, אבל במשחק זה עבד.');
    if (p.bot) line(v, 'muted', 'הבוט שלנו: ', p.bot === p.uci ? 'אותו מהלך ✓' : bdi(apply(p.fen, p.bot).san));
    const next = () => { v.actions.replaceChildren(btn('המשך', () => { s.i++; store(); step(); }, 'btn primary')); };
    const replay = () => { v.set(apply(p.fen, p.uci).fen, false); showMove(v, p.uci, p.cls); };
    resume = replay;
    if (!p.why) return next();
    line(v, '', 'למה טל שיחק את זה?');
    p.why.keys.forEach((k, n) => v.options.append(btn(reasons[k], () => {
      [...v.options.children].forEach((b, m) => { b.disabled = true; if (m === p.why.answer) b.classList.add('right'); else if (m === n) b.classList.add('wrong'); });
      s.whyN++; s.max += 1;
      if (n === p.why.answer) { s.whyOk++; s.score += 1; }
      head(); next();
    })));
  }

  function summary() {
    phase = 'summary';
    s.done = true; store();
    clear(v);
    v.head.textContent = 'סוף המשחק';
    line(v, 'ok', `ניקוד: ${pts(s.score)} מתוך ${pts(s.max)}`);
    line(v, '', `פגעת בדיוק בניסיון ראשון: ${s.first} מתוך ${s.asked}`);
    if (s.whyN) line(v, '', `שאלות "למה": ${s.whyOk} מתוך ${s.whyN}`);
    if (s.botN) line(v, '', `אתה מול הבוט: אתה ${s.youOnBot}, הבוט ${s.botHit}, מתוך ${s.botN}`);
    const tal = (white) => (ch.color === 'w' ? white : 100 - white);
    const swings = plies.map((p, k) => ({ p, k, d: k ? tal(p.white) - tal(plies[k - 1].white) : 0 })).filter((x) => x.d >= 8).sort((a, b) => b.d - a.d).slice(0, 3).sort((a, b) => a.k - b.k);
    if (swings.length) {
      line(v, '', 'איפה המשחק הוכרע (לחץ לראות):');
      for (const { p, k } of swings) {
        const b = btn('', () => { v.set(apply(p.fen, p.uci).fen, false); showMove(v, p.uci, p.cls); setEval(v, p.white); [...v.moves.children].forEach((m, n) => m.setAttribute('aria-current', String(n === k))); });
        b.append(p.fen.split(' ')[1] === ch.color ? 'טל: ' : 'היריב: ', bdi(`${p.fen.split(' ')[5]}${p.fen.split(' ')[1] === 'w' ? '.' : '…'}${p.san}`));
        v.options.append(b);
      }
    }
    v.actions.replaceChildren(btn('חזרה לקורס', () => coursePage(c), 'btn primary'), btn('שחק שוב', () => { s = fresh(); s.done = false; store(); step(); }));
    resume = () => {};
  }

  // a finished game starts over; an unfinished one resumes where it stopped
  s.done = false;
  step();
}

/* ---------- an exam: new positions, one try each ---------- */
function playExam(c, it) {
  where = { c: c.id };
  const list = it.exam, v = screen(`${c.title} · ${it.title}`, list[0].fen.split(' ')[1], list[0].fen);
  let i = 0, ok = 0;
  async function step() {
    if (v.dead) return;
    clear(v); v.marks.replaceChildren(); setEval(v, null);
    v.head.textContent = `עמדה ${Math.min(i + 1, list.length)} מתוך ${list.length} · נכון ${ok} · עוברים עם ${passMark(list.length)}`;
    if (i >= list.length) {
      saved[it.id] = { best: Math.max(ok, saved[it.id]?.best ?? 0) }; save();
      line(v, ok >= passMark(list.length) ? 'ok' : 'no', ok >= passMark(list.length) ? `עברת: ${ok} מתוך ${list.length}` : `${ok} מתוך ${list.length}. עוד ניסיון ואתה שם.`);
      v.actions.replaceChildren(btn('חזרה לקורס', () => coursePage(c), 'btn primary'), btn('שוב', () => { i = 0; ok = 0; step(); }));
      return;
    }
    const p = list[i], side = p.fen.split(' ')[1];
    await v.turn(side); if (v.dead) return;
    await v.set(p.fen, false);
    line(v, '', `${side === 'w' ? 'הלבן' : 'השחור'} בתור. מה טל שיחק?`);
    listen(v, p.fen, p.table, async (raw) => {
      const u = asTal(raw, p.uci), [grade, reply] = p.table[raw] ?? p.table[u];
      const right = u === p.uci || grade === 2;
      clear(v);
      if (right) ok++;
      else {
        const san = await answerTo(v, p.fen, raw, reply);
        if (v.dead) return;
        if (san) line(v, 'no', 'היריב היה עונה ', bdi(san));
        await wait(1200); if (v.dead) return;
      }
      if (right && u !== p.uci) { await wait(900); if (v.dead) return; }
      await v.set(apply(p.fen, p.uci).fen);
      showMove(v, p.uci);
      line(v, right ? 'ok' : 'no', u === p.uci ? 'נכון: ' : right ? 'גם טוב. טל שיחק ' : 'טל שיחק ', bdi(p.san));
      if (p.why) line(v, '', `הרעיון: ${reasons[p.why.keys[p.why.answer]]}`);
      line(v, 'muted', bdi(p.from));
      v.actions.replaceChildren(btn('המשך', () => { i++; step(); }, 'btn primary'));
    });
  }
  step();
}

document.getElementById('home').onclick = home;
function start(data) {
  const c = courses.find((x) => x.id === data?.c), it = c && items(c).find((x) => x.id === data.it);
  if (it?.type === 'game') playGame(c, it);
  else if (c) coursePage(c);
  else home();
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => where);
if (hot?.ready) hot.ready(start);
else start(hot?.data);
