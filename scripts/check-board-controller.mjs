import test from 'node:test';
import assert from 'node:assert/strict';
import {Chess} from '../public/vendor/veyra-rules/chess-compat.js';
import {destinations} from '../dist/src/board-controller.js';
const from=(position,square)=>destinations(Chess,position,square);
test('pinned rook cannot move sideways and capture is distinct',()=>{
  const targets=from('4r1k1/8/8/8/8/8/4R3/4K3 w - - 0 1','e2');
  assert.equal(targets.has('d2'),false);
  assert.equal(targets.get('e8'),true);
  assert.equal(targets.get('e3'),false);
});
test('en passant uses actual right and disappears after expiry',()=>{
  const fen='4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2';
  assert.equal(from(fen,'e5').get('d6'),true);
  assert.equal(from(fen.replace('d6','-'),'e5').has('d6'),false);
});
test('one destination for four promotions and legal castling',()=>{
  assert.equal(from('4k3/P7/8/8/8/8/8/4K3 w - - 0 1','a7').size,1);
  assert.equal(from('4k3/8/8/8/8/8/8/4K2R w K - 0 1','e1').get('g1'),false);
});
test('black moves, off-turn and malformed boards',()=>{
  assert.equal(from('4k3/8/3p4/4P3/8/8/8/4K3 b - - 0 1','d6').get('e5'),true);
  assert.equal(from(new Chess().fen(),'d7').size,0);
  assert.equal(from('bad','e1').size,0);
});
test('diagrams with no turn metadata support each side without inventing special rights',()=>{
  const diagram=new Chess().fen().split(' ')[0];
  assert.equal(from(diagram,'e7').get('e5'),false);
  assert.equal(from(diagram,'b1').get('c3'),false);
});
test('a rapid switch back while the board is turning preserves the latest side',async()=>{
  const {managedBoard,syncBoardPosition}=await import('../dist/src/board-controller.js');
  let finish;
  class Board{
    state={extensionPoints:{}};
    view={};
    context={addEventListener(){}};
    position=new Chess().fen();
    getPosition(){return this.position}
    getOrientation(){return this.side||'w'}
    positionAnimationsQueue={};
    setOrientation(side){
      this.boardTurning=true;
      return new Promise(resolve=>{finish=()=>{this.side=side;this.boardTurning=false;resolve()}});
    }
  }
  const b=new (managedBoard(Board))({addEventListener(){}});
  syncBoardPosition(b,b.position,false,'b');
  await Promise.resolve();
  syncBoardPosition(b,b.position,false,'w');
  await Promise.resolve();
  finish();await Promise.resolve();
  finish();await Promise.resolve();
  assert.equal(b.getOrientation(),'w');
});
