import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from '../public/vendor/veyra-rules/chess-compat.js';
import { memory, memoryDeck, pieces } from '../dist/src/vision-training.js';

test('existing progress points at the same boards',()=>{
  assert.deepEqual(memoryDeck.slice(0,6).map(x=>x.fen), memory);
});
test('three distinct boards at each difficulty',()=>{
  assert.equal(memoryDeck.length,18);
  assert.equal(new Set(memoryDeck.map(x=>x.fen.split(' ')[0])).size,18);
});
for(const [i,{fen,tip}] of memoryDeck.entries()){
  test('memory board '+(i+1)+' loads, remains playable and has bilingual feedback',()=>{
    const game=new Chess(fen);
    const board=pieces(game);
    assert.equal(Object.keys(board).length,3+i%6);
    assert.equal(game.isGameOver(),false);
    assert.ok(game.moves().length>0);
    assert.match(tip[0],/[א-ת]/);
    assert.match(tip[1],/[A-Za-z]{3}/);
    assert.deepEqual(tip[0].match(/[a-h][1-8]/g),tip[1].match(/[a-h][1-8]/g));
    assert.ok(tip.every(text=>text.length<105));
  });
}
