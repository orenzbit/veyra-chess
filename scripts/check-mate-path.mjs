import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Chess} from '../rules-src/chess-compat.mjs';
import {tableHash,chapters,solveStep,startFen,tableIndex,shortestMove,chooseCard} from '../dist/src/mate-path.js';
const data={};
for(const p of ['r','q']){
  data[p]=readFileSync('public/data/mate-'+p+'.bin');
  test(p+' exact table integrity',()=>{
    assert.equal(data[p].length,64**3);
    assert.equal(createHash('sha256').update(data[p]).digest('hex'),tableHash[p]);
  });
}
chapters.forEach(({piece,side,index},i)=>test('mate in '+(i+1)+' against longest resistance',()=>{
  const t=data[piece];
  for(const id of [index||chooseCard(t,i+1,0),chooseCard(t,i+1,8712)]){
    let f=startFen(id,piece,side);
    assert.equal(tableIndex(new Chess(f),piece,side),id);
    for(let j=i+1;j>0;j--){
      assert.equal(t[tableIndex(new Chess(f),piece,side)],j);
      const r=shortestMove(Chess,f,t,piece);
      assert.equal(r.kind,j===1?'mate':'progress');
      const board=new Chess(r.after);
      if(j>1){
        for(const m of board.moves({verbose:true})){
          assert.ok(!m.captured);
          board.move({from:m.from,to:m.to});
          const n=t[tableIndex(board,piece,side)];
          assert.ok(n>=1&&n<=j-1);
          board.undo();
        }
      }else assert.ok(board.isCheckmate());
      f=r.fen;
    }
  }
}));
test('stalemate, illegal input and equivalent starts',()=>{
  const [one,two]=chapters.map(({index})=>startFen(index,'q','w'));
  const attempt=(fen,u)=>solveStep(Chess,fen,data.q,'q',u);
  assert.equal(attempt(one,'g5g6').kind,'stalemate');
  assert.equal(attempt(one,'g5g7').kind,'mate');
  assert.throws(()=>attempt(one,'g5g7q'));
  assert.throws(()=>attempt(one,'g5a4'));
  assert.equal(attempt(two,'f6g6').kind,'progress');
  assert.equal(attempt(two,'f5g4').kind,'progress');
});
