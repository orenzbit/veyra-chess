import assert from 'node:assert/strict';
import {Chess} from '../rules-src/chess-compat.mjs';
import {reviewResult} from '../src/review-result.ts';
import {mood} from '../src/owl.ts';
const c=new Chess('r2qkbnr/pp2pppp/8/4N3/2BP4/2N5/PPb2PPP/R1B1K2R w KQkq - 0 9');
assert.equal(c.move('Bxf7#').san,'Bxf7#');
assert.equal(reviewResult(c,null,[]).title,'לבן ניצח במט');
assert.equal(reviewResult(c,null,[],'white').title,'ניצחת במט');
assert.equal(reviewResult(c,null,[],'black').kind,'loss');
assert.equal(reviewResult(c,{playerColor:'white'},[],'black').kind,'win');
const black=new Chess();black.loadPgn('1. f3 e5 2. g4 Qh4# 0-1');
assert.equal(reviewResult(black,{playerColor:'black'},[]).title,'ניצחת במט');
assert.equal(reviewResult(black,{playerColor:'white'},[]).kind,'loss');
for(const [result,kind] of [['1-0','win'],['0-1','loss'],['1/2-1/2','draw'],['*',null]]){
 const game=new Chess();
 game.loadPgn('[White "Player"]\n[Black "Opponent"]\n[Result "'+result+'"]\n\n1. e4 e5 '+result);
 assert.equal(reviewResult(game,null,['PLAYER']).kind,kind);
 assert.equal(reviewResult(game,null,['opponent']).kind,kind==='win'?'loss':kind==='loss'?'win':kind);
}
for(const kind of ['win','loss','draw'])assert.equal(reviewResult(new Chess(),{playerColor:'black',result:kind},[]).kind,kind);
assert.equal(reviewResult(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'),null,[]).title,'תיקו בפאט');
assert.equal(mood('draw',false,false),'draw');
assert.equal(mood('neutral',false,false),'neutral');
console.log('PASS 21 result checks');
