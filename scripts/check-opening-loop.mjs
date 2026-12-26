// Check of the generic opening unit loop (src/opening-loop.ts).
// Verifies stage transitions, forced correction, the hardest-moves queue, graded hints, reconstruction
// looping back through review exactly once, completion, recommended order, and that EVERY repertoire
// opening/line can enter and finish the loop data-driven (no per-opening handcrafting).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  applyOpponentMove, applyVerdict, createLoop, currentPly, decisionPlies, decisionsLeft,
  earnsLearnedMark, hintText, isUserTurn, loopProgress, nextRecommended, recommendedOrder, requestHint, shouldReveal, stageDecisions,
} from '../src/opening-loop.ts';
import { squareFromPoint } from '../public/vendor/cm-chessboard/src/view/VisualMoveInput.js';

let passed = 0;
function test(name, fn) {
  try { fn(); passed += 1; console.log(`ok - ${name}`); }
  catch (error) { console.error(`FAIL - ${name}\n  ${error.message}`); process.exitCode = 1; }
}

// Play a whole unit perfectly: opponent plies auto-advance, user plies are correct.
function playPerfect(total, userIsWhite, state = createLoop(total, userIsWhite)) {
  let guard = 0;
  while (state.stage !== 'complete' && guard++ < 10000) {
    state = isUserTurn(state, total, userIsWhite) ? applyVerdict(state, total, true) : applyOpponentMove(state, total);
  }
  assert.equal(state.stage, 'complete', 'unit must terminate');
  return state;
}

test('perfect play walks learn -> practice -> reconstruct -> complete (no review needed)', () => {
  const stages = [];
  let s = createLoop(16, false); // Black to move on odd plies, like the Najdorf line
  let guard = 0;
  while (s.stage !== 'complete' && guard++ < 1000) {
    if (stages.at(-1) !== s.stage) stages.push(s.stage);
    s = isUserTurn(s, 16, false) ? applyVerdict(s, 16, true) : applyOpponentMove(s, 16);
  }
  assert.deepEqual(stages, ['learn', 'practice', 'reconstruct']);
  assert.equal(s.wrongAttempts, 0);
  assert.ok(earnsLearnedMark(s));
  assert.equal(loopProgress(s, 16, false), 1);
});

test('wrong move never advances and joins the hardest-moves queue', () => {
  let s = createLoop(10, true);
  s = playPerfect(10, true, { ...s, stage: 'practice', ply: 0 });
  // redo manually: practice with a mistake at ply 2
  s = { ...createLoop(10, true), stage: 'practice', ply: 0 };
  s = applyVerdict(s, 10, true); // ply 0 correct
  s = applyOpponentMove(s, 10); // ply 1 opponent
  assert.equal(currentPly(s, 10), 2);
  s = applyVerdict(s, 10, false);
  assert.equal(currentPly(s, 10), 2, 'forced correction: still on the same ply');
  assert.deepEqual(s.mistakes, [2]);
  assert.equal(s.wrongAttempts, 1);
  s = applyVerdict(s, 10, true);
  while (s.stage === 'practice') s = isUserTurn(s, 10, true) ? applyVerdict(s, 10, true) : applyOpponentMove(s, 10);
  assert.equal(s.stage, 'review');
  assert.deepEqual(s.queue, [2]);
  assert.equal(decisionsLeft(s, 10, true), 1);
  s = applyVerdict(s, 10, false); // still hard: stays in queue
  assert.deepEqual(s.queue, [2]);
  s = applyVerdict(s, 10, true);
  assert.equal(s.stage, 'reconstruct');
  s = playPerfect(10, true, s);
  assert.equal(s.stage, 'complete');
});

test('graded hints cost more each level, mark the position helped, and cap at the move', () => {
  let s = { ...createLoop(8, true), stage: 'practice', ply: 0 };
  s = requestHint(s, 8); assert.equal(s.hintLevel, 1); assert.equal(s.hintCost, 1);
  s = requestHint(s, 8); assert.equal(s.hintLevel, 2); assert.equal(s.hintCost, 3);
  s = requestHint(s, 8); assert.equal(s.hintLevel, 3); assert.equal(s.hintCost, 6);
  s = requestHint(s, 8); assert.equal(s.hintLevel, 3); assert.equal(s.hintCost, 6, 'no cost past level 3');
  assert.deepEqual(s.helped, [0]);
  assert.match(hintText('Nf3', 1, false), /כלי קל/);
  assert.match(hintText('Nf3', 2, false, 'g1'), /פרש.*g1/);
  assert.match(hintText('Nf3', 3, true), /Nf3/);
  assert.match(hintText('O-O', 1, true), /castle/i);
  assert.match(hintText('exd5', 1, false), /לכידה/);
  // hints are not sold during learn (the move is already shown)
  const learn = createLoop(8, true);
  assert.equal(requestHint(learn, 8).hintCost, 0);
});

test('messy reconstruction loops through review once, then completes', () => {
  let s = { ...createLoop(6, true), stage: 'reconstruct', ply: 0, reconstructPass: 1 };
  s = applyVerdict(s, 6, false); // mistake at ply 0 in reconstruction
  s = playPerfect(6, true, s);
  // playPerfect drives through review + second reconstruct; the pass counter proves the loop happened
  assert.equal(s.reconstructPass, 2);
  assert.equal(s.stage, 'complete');
});

test('progress moves forward at every stage boundary', () => {
  const total = 12;
  const learn = createLoop(total, false);
  const practice = { ...learn, stage: 'practice' };
  const review = { ...learn, stage: 'review', queue: [3], mistakes: [3] };
  const reconstruct = { ...learn, stage: 'reconstruct' };
  const values = [learn, practice, review, reconstruct].map((s) => loopProgress(s, total, false));
  for (let i = 1; i < values.length; i++) assert.ok(values[i] > values[i - 1], `progress ${values}`);
});

test('recommended order is soft: starred first, shorter next, nothing removed', () => {
  const lines = [
    { id: 'long', name: 'Long', moves: [1, 2, 3, 4, 5] },
    { id: 'core', name: 'Core', star: true, moves: [1, 2, 3, 4, 5, 6] },
    { id: 'short', name: 'Short', moves: [1, 2] },
  ];
  assert.deepEqual(recommendedOrder(lines).map((l) => l.id), ['core', 'short', 'long']);
  assert.equal(nextRecommended(lines, new Set(['core'])).id, 'short');
  assert.equal(nextRecommended(lines, new Set(['core', 'short', 'long'])), null);
  assert.equal(nextRecommended(lines, new Set(), 'core').id, 'short');
});

test('every repertoire opening and line can enter and finish the loop', () => {
  const openings = JSON.parse(readFileSync('public/data/repertoire.json', 'utf8'));
  assert.ok(openings.length >= 70, `expected the full repertoire, got ${openings.length} openings`);
  let linesChecked = 0;
  for (const op of openings) {
    const userIsWhite = op.color === 'w';
    assert.ok(op.lines.length > 0, `${op.id}: no lines`);
    for (const line of op.lines) {
      const total = line.moves.length;
      assert.ok(total > 0, `${op.id}/${line.id}: empty line`);
      assert.ok(decisionPlies(total, userIsWhite).length > 0 || total === 1, `${op.id}/${line.id}: no decisions`);
      const done = playPerfect(total, userIsWhite);
      assert.equal(done.stage, 'complete', `${op.id}/${line.id}`);
      // a mistake at the first decision must surface in review for every line that has one
      const first = decisionPlies(total, userIsWhite)[0];
      if (first !== undefined) {
        let s = { ...createLoop(total, userIsWhite), stage: 'practice', ply: 0 };
        let guard = 0;
        while (s.stage === 'practice' && guard++ < 10000) {
          if (isUserTurn(s, total, userIsWhite)) {
            if (currentPly(s, total) === first) s = applyVerdict(s, total, false);
            s = applyVerdict(s, total, true);
          } else s = applyOpponentMove(s, total);
        }
        assert.equal(s.stage, 'review', `${op.id}/${line.id}: mistake must reach review`);
        assert.ok(s.queue.includes(first), `${op.id}/${line.id}: review queue must contain ply ${first}`);
      }
      linesChecked += 1;
    }
  }
  console.log(`  loop sweep: ${openings.length} openings, ${linesChecked} lines`);
});

test('mistake does not reveal the answer until hint 3 or two failed tries', () => {
  let s = { ...createLoop(10, false), stage: 'practice', ply: 1 };
  assert.equal(shouldReveal(s), false);
  s = applyVerdict(s, 10, false);
  assert.equal(s.attemptsAtPly, 1);
  assert.equal(shouldReveal(s), false, 'first mistake: retry only, no answer');
  s = applyVerdict(s, 10, false);
  assert.equal(shouldReveal(s), true, 'second failed try reveals');
  let h = { ...createLoop(10, false), stage: 'practice', ply: 1 };
  h = requestHint(requestHint(h, 10), 10);
  assert.equal(shouldReveal(h), false, 'hint 2 still hides the move');
  h = requestHint(h, 10);
  assert.equal(shouldReveal(h), true, 'hint 3 is the reveal');
  assert.equal(shouldReveal(createLoop(10, false)), true, 'learn stage already shows the move');
  // attempts reset when the decision is finally played
  s = applyVerdict(s, 10, true);
  assert.equal(s.attemptsAtPly, 0);
});

test('hints 1 and 2 differ and name the area; stage counter counts decisions', () => {
  const h1 = hintText('Nf3', 1, false, 'g1', 'f3');
  const h2 = hintText('Nf3', 2, false, 'g1', 'f3');
  assert.notEqual(h1, h2);
  assert.match(h1, /אגף המלך/);
  assert.match(h2, /פרש.*g1.*אגף המלך/);
  assert.ok(!h1.includes('Nf3') && !h2.includes('Nf3'), 'hints 1-2 never name the move');
  let s = { ...createLoop(16, false), stage: 'practice', ply: 5 };
  assert.deepEqual(stageDecisions(s, 16, false), { done: 2, total: 8 });
  s = { ...s, stage: 'review', queue: [3], mistakes: [3, 5], helped: [] };
  assert.deepEqual(stageDecisions(s, 16, false), { done: 1, total: 2 });
});


test('board hit-testing maps pointer coordinates to squares, both orientations', () => {
  const rect = { left: 100, top: 50, width: 480, height: 480 }; // 60px squares
  // Black orientation (Najdorf): h-file on the left, rank 1 on top.
  assert.equal(squareFromPoint(rect, 100 + 30, 50 + 30, 'b'), 'h1');
  assert.equal(squareFromPoint(rect, 100 + 7 * 60 + 30, 50 + 7 * 60 + 30, 'b'), 'a8');
  // cxd4 as Black: c5 -> d4 must land exactly, capture square included.
  assert.equal(squareFromPoint(rect, 100 + 5 * 60 + 30, 50 + 4 * 60 + 30, 'b'), 'c5');
  assert.equal(squareFromPoint(rect, 100 + 4 * 60 + 30, 50 + 3 * 60 + 30, 'b'), 'd4');
  // White orientation, and a stretched rect still maps by proportion.
  assert.equal(squareFromPoint(rect, 100 + 30, 50 + 30, 'w'), 'a8');
  assert.equal(squareFromPoint({ left: 0, top: 0, width: 240, height: 480 }, 15, 30, 'w'), 'a8');
  // Outside the board is an input miss (null), never a judged move.
  assert.equal(squareFromPoint(rect, 99, 200, 'b'), null);
  assert.equal(squareFromPoint(rect, 200, 50 + 481, 'b'), null);
  // Frame border is excluded from the playable area.
  assert.equal(squareFromPoint(rect, 100 + 19, 50 + 30, 'w', 0.04), null);
  assert.equal(squareFromPoint(rect, 100 + 25, 50 + 30, 'w', 0.04), 'a8');
});

test('immersive openings board, gate position and repeat explanation are wired', () => {
  const css = readFileSync('public/styles.css', 'utf8');
  const main = readFileSync('src/main.ts', 'utf8');
  assert.match(css, /\.open-board-wrap\{width:min\(100%,92vw/);
  assert.match(css, /\.openings-shell:has\(\.open-grid\.unit-active\) \.openings-hero\{display:none\}/);
  assert.match(css, /\.coordinates \.coordinate[^}]*font-size:clamp\(11px/);
  assert.match(css, /\.board\{width:100%;height:auto;aspect-ratio:1\/1/);
  assert.ok(!css.includes('.open-board-wrap{width:min(520px'), 'unit board must not be capped at 520px');
  assert.match(main, /const boardPly=understoodGate\?moves\.length:ply/);
  assert.match(main, /השחזור עוד לא היה נקי/);
  assert.match(main, /open-loop-repeat/);
});

test('no blank-board flash: orientation guarded, markers split from position', () => {
  const main = readFileSync('src/main.ts', 'utf8');
  const vendor = readFileSync('public/vendor/cm-chessboard/src/Chessboard.js', 'utf8');
  const input = readFileSync('public/vendor/cm-chessboard/src/view/VisualMoveInput.js', 'utf8');
  const css = readFileSync('public/styles.css', 'utf8');
  // Vendor: same-colour setOrientation is a no-op (no turn animation / empty redraw).
  assert.match(vendor, /if \(color === this\.state\.orientation\) return/);
  // Openings effect guards orientation and skips redundant setPosition.
  assert.match(main, /getOrientation\(\)!==orientation/);
  assert.match(main, /getPosition\(\)!==fen/);
  // Position effect must not depend on loopMark; markers have their own effect.
  assert.ok(!/\},\[oi,li,boardPly,op&&op\.id,session,loopMark\]\)/.test(main), 'position effect must not re-run on marker changes');
  assert.match(main, /drawLoopMarkers\(boardObj\.current,loopMark\);\},\[loopMark,oi,li\]\)/);
  // Drag ghost moves by transform only, coalesced per frame.
  assert.match(input, /translate3d/);
  assert.match(input, /will-change: transform/);
  // Board sizing uses svh so mobile chrome show/hide never rescales the board.
  assert.match(css, /\.open-board-wrap\{width:min\(100%,92vw,max\(320px,calc\(100svh/);
});

test('click-click, upright pieces, coordinates inside squares, no scroll jump', () => {
  const main = readFileSync('src/main.ts', 'utf8');
  const input = readFileSync('src/opening-board-input.ts', 'utf8');
  const css = readFileSync('public/styles.css', 'utf8');
  const view = readFileSync('public/vendor/cm-chessboard/src/view/ChessboardView.js', 'utf8');
  const drag = readFileSync('public/vendor/cm-chessboard/src/view/VisualMoveInput.js', 'utf8');
  // Click move must not be moved twice (vendor completion + position effect).
  assert.match(input, /ev\.animate = false/);
  // Drag ghost is position:fixed, so it follows client (not page) coordinates.
  assert.ok(!drag.includes('moveDraggablePiece(pageX'), 'ghost must use client coords');
  // Coordinates sit inside corner squares, readable size.
  assert.match(view, /scalingY \* 13/);
  assert.match(view, /text-anchor/);
  // Boards LTR/upright inside the RTL shell; no rotation anywhere on pieces.
  assert.match(css, /\.open-board-wrap,\.bot-board-wrap[^}]*direction:ltr/);
  assert.ok(!/\.piece\{[^}]*rotate/.test(css), 'pieces must never be rotated');
  // Unit never scroll-jumps; bot board large with coordinates.
  assert.ok(!/scrollIntoView\(\{block:'center'/.test(main.split('No scrollIntoView')[1]?.split('useEffect')[0] || ''), 'no unit scroll jump');
  assert.match(css, /\.bot-board-wrap\{width:min\(100%,94vw/);
  assert.ok((main.match(/showCoordinates:true/g) || []).length >= 3, 'openings+bot+review coordinates');
});

test('legal-move dots/rings everywhere + smooth grab-offset drag', () => {
  const drag = readFileSync('public/vendor/cm-chessboard/src/view/VisualMoveInput.js', 'utf8');
  const view = readFileSync('public/vendor/cm-chessboard/src/view/ChessboardView.js', 'utf8');
  const css = readFileSync('public/vendor/cm-chessboard/chessboard.css', 'utf8');
  // Dots for empty legal squares, rings for captures, origin + hover highlight.
  assert.match(drag, /legal-dot/); assert.match(drag, /legal-ring/);
  assert.match(drag, /legal-origin/); assert.match(drag, /legal-hover/);
  assert.match(drag, /clearLegalHints/);
  assert.match(view, /data\.legalMoves/);
  assert.match(css, /\.legal-move-hints \.legal-dot/);
  assert.match(css, /touch-action: none/);
  // Every movable board supplies exact legal moves from its own position.
  for (const f of ['src/opening-board-input.ts','src/main.ts','src/bot-courses-ui.ts','src/learn-page.ts','src/puzzle-page.ts','src/puzzle/board-view.ts']) {
    assert.match(readFileSync(f, 'utf8'), /ev\.legalMoves = legalMoveHints|ev\.legalMoves=legalMoveHints/, f + ' supplies legalMoves');
  }
  // Zero jump at drag start: grab offset preserved, ghost placed before first move.
  assert.match(drag, /grabOffset = \{x: params\.point\.x - center\.x/);
  assert.match(drag, /placeGhost\(this\.lastPointer\.x/);
  assert.match(drag, /x - this\.grabOffset\.x/);
  // Smooth settle + snap-back glides, lifted scale/shadow.
  assert.match(drag, /animateGhostTo\(this\.squareCenterClient\(this\.toSquare\), 90\)/);
  assert.match(drag, /animateGhostTo\(this\.squareCenterClient\(from\), 170\)/);
  assert.match(drag, /drop-shadow/);
  assert.match(drag, /scale\(\$\{lifted \? 1\.08 : 1\}\)/);
});

test('opponent move is one constant ease-out slide, no teleport/flash', () => {
  const q = readFileSync('public/vendor/cm-chessboard/src/view/PositionAnimationsQueue.js', 'utf8');
  assert.ok(!q.includes('duration / (1 + Math.pow'), 'queue must not shrink animation duration');
  assert.match(q, /1 - Math\.pow\(1 - t, 3\)/, 'ease-out cubic');
  assert.ok(!q.includes('progress > 0.99'), 'no early snap to final frame');
  assert.match(q, /animatedItem\.captured = true/, 'captured piece hidden at slide start');
  assert.ok(!/new PositionsAnimation\(this\.chessboard\.view,\s*positionFrom, positionTo, animated \? duration : 0/.test(q), 'non-animated is instant, not a fade');
  // Guided board animates opponent replies instead of teleporting.
  const guided = readFileSync('src/bot-courses-ui.ts', 'utf8');
  assert.match(guided, /setPosition\(fen, true\)/);
  assert.match(guided, /animationDuration: 260/);
  // Openings opponent delay is one consistent beat after the learner settles.
  assert.match(readFileSync('src/main.ts', 'utf8'), /applyOpponentMove\(loop,moves\.length\).*\},350\)/s);
});

console.log(`opening-loop: ${passed} checks passed`);
if (process.exitCode) process.exit(process.exitCode);
