// Focused regression coverage for legal move target generation and board input lifecycle.
import assert from 'node:assert/strict';
import { Chess } from '../rules-src/chess-compat.mjs';
import { attachLegalTargets, legalTargetsFor } from '../src/legal-targets.ts';
import { blindfoldLegalTargets } from '../src/blindfold-visibility.ts';

const targets = (fen, from) => new Map(legalTargetsFor(Chess, fen, from).map((item) => [item.square, item.capture]));

const start = targets(new Chess().fen(), 'e2');
assert.equal(start.get('e3'), false, 'single pawn step is an empty target');
assert.equal(start.get('e4'), false, 'double pawn step is an empty target');
assert.equal(start.size, 2, 'only legal destinations are returned');

const captureFen = '4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1';
assert.equal(targets(captureFen, 'e4').get('d5'), true, 'occupied capture uses a ring');
assert.equal(targets(captureFen, 'e4').get('e5'), false, 'empty advance uses a dot');

const promotionFen = '1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1';
const promotions = targets(promotionFen, 'a7');
assert.equal(promotions.size, 2, 'promotion choices share destination markers');
assert.equal(promotions.get('a8'), false);
assert.equal(promotions.get('b8'), true);
const blindfoldVisibleCapture = new Map(blindfoldLegalTargets(new Chess(promotionFen), 1, 'a7', new Chess(promotionFen).moves({verbose:true})).map((item) => [item.square, item.capture]));
assert.equal(blindfoldVisibleCapture.get('b8'), false, 'a hidden rook capture is displayed as an empty dot');
assert.equal(new Map(blindfoldLegalTargets(new Chess(captureFen), 1, 'e4', new Chess(captureFen).moves({verbose:true})).map((item) => [item.square, item.capture])).get('d5'), true, 'a visibly rendered pawn capture keeps its ring');

const enPassantFen = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1';
assert.equal(targets(enPassantFen, 'e5').get('d6'), false, 'en passant remains a legal empty-square dot, matching opening study');

const pinned='4r1k1/8/8/8/8/8/4N3/4K3 w - - 0 1';
assert.equal(targets(pinned,'e2').size,0,'a pinned knight cannot expose its king');
for (const level of [3,4]) {
  const game=new Chess(captureFen);
  const marks=blindfoldLegalTargets(game,level,'e4',game.moves({verbose:true}));
  assert.equal(marks.find(m=>m.square==='d5').capture,level===3,'only visible pawn captures use rings');
}

const castleFen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
const kingTargets = targets(castleFen, 'e1');
assert.equal(kingTargets.has('c1'), true, 'queenside castling target comes from the rules engine');
assert.equal(kingTargets.has('g1'), true, 'kingside castling target comes from the rules engine');

// A tiny board surface exercises selection, orientation, disable, position changes, and cleanup.
const makeSvg = (tag) => ({ tag, attributes: {}, children: [], parentNode: null,
  setAttribute(name, value) { this.attributes[name] = String(value); },
  appendChild(child) { child.parentNode = this; this.children.push(child); },
  remove() { if (!this.parentNode) return; this.parentNode.children = this.parentNode.children.filter((x) => x !== this); this.parentNode = null; } });
globalThis.document = { createElementNS: (_ns, tag) => makeSvg(tag) };
const callbacks = { moveInput: [], positionChanged: [], boardChanged: [], moveInputToggled: [], destroy: [] };
let fen = captureFen;
let active = true;
let turned = false;
const layer = makeSvg('g');
const board = { state: { extensionPoints: callbacks }, view: {
  markersTopLayer: layer, squareWidth: 100, squareHeight: 100,
  squareToPoint(square) { const file = square.charCodeAt(0) - 97; const rank = Number(square[1]); return turned ? { x: (7 - file) * 100, y: (rank - 1) * 100 } : { x: file * 100, y: (8 - rank) * 100 }; },
} };
const detach = attachLegalTargets(board, Chess, () => fen, () => active);
const input = callbacks.moveInput[0];
input({ type: 'moveInputStarted', squareFrom: 'e4', moveInputCallbackResult: true });
assert.equal(layer.children.length, 2, 'selection draws the two current legal destinations');
const ring = layer.children.find((x) => x.attributes.stroke);
assert.equal(ring?.attributes.stroke, '#15322665');
assert.equal(ring?.attributes.cx, '350', 'capture ring follows orientation-aware square coordinates');
assert.equal(ring?.attributes.cy, '350');

input({ type: 'moveInputCanceled' });
assert.equal(layer.children.length, 0, 'cancellation clears markers');
input({ type: 'moveInputStarted', squareFrom: 'e4', moveInputCallbackResult: true });
active = false;
input({ type: 'moveInputStarted', squareFrom: 'e4', moveInputCallbackResult: false });
assert.equal(layer.children.length, 0, 'inactive/invalid starts never leave markers');
active = true;
input({ type: 'moveInputStarted', squareFrom: 'e4', moveInputCallbackResult: true });
fen = new Chess().fen();
callbacks.positionChanged[0]();
assert.equal(layer.children.length, 0, 'position changes clear old-FEN markers');
turned = true;
callbacks.boardChanged[0]();
assert.equal(layer.children.length, 0, 'orientation changes clear markers before they can be stale');
input({ type: 'moveInputStarted', squareFrom: 'e2', moveInputCallbackResult: true });
assert.equal(layer.children[0].attributes.cx, '350', 'black orientation uses board square mapping');
input({ type: 'validateMoveInput', squareFrom: 'e2', squareTo: 'e4' });
assert.equal(layer.children.length, 0, 'attempted moves clear markers even when promotion or validation is deferred');
input({ type: 'moveInputFinished' });
assert.equal(layer.children.length, 0, 'completed input clears markers');
input({ type: 'moveInputStarted', squareFrom: 'e2', moveInputCallbackResult: true });
detach();
assert.equal(layer.children.length, 0, 'detach clears rendered markers');
assert.equal(callbacks.moveInput.includes(input), false, 'detach removes lifecycle listeners');

console.log('Legal target checks passed: 29 assertions across rule and lifecycle cases.');
