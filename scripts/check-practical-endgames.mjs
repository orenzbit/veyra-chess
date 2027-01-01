import test from 'node:test';
import assert from 'node:assert/strict';
import {Chess} from '../public/vendor/veyra-rules/chess-compat.js';
import {deck} from '../dist/src/endgame-deck.js';
import {nextExercise,resultLog,replayGame,verdict} from '../dist/src/endgame-practice.js';
test('1,000 original compositions, balanced sides, ten distinct material groups',()=>{
  assert.equal(new Set(deck.map(x=>x.fen.split(' ')[0])).size,1000);
  const counts=[100,150,75,75,75,75,100,100,150,100];
  for(const [type,n] of counts.entries()){
    const cards=deck.filter(c=>c.type===type);
    assert.equal(cards.length,n);
    assert.equal(cards.filter(c=>c.fen.includes(' b ')).length,Math.floor(n/2));
    for(const c of cards){
      const g=new Chess(c.fen);
      assert.equal(g.fen(),c.fen);
      assert.ok(!g.isGameOver()&&!g.isCheck());
      const rows=g.board().flat().filter(Boolean);
      assert.ok(rows.length>=6);
      if(type!==9){
        const officers=color=>rows.filter(p=>p.color===color&&!['k','p'].includes(p.type)).map(p=>p.type).sort().join('');
        const [me,them]=g.turn()==='w'?['w','b']:['b','w'];
        assert.equal(officers(me)+'/'+officers(them),['/','r/r','b/b','n/n','b/n','q/q','br/br','nr/nr','br/nr'][type]);
        const pawns=color=>rows.filter(p=>p.color===color&&p.type==='p').length;
        assert.equal(pawns(me)-pawns(them),type===6?1:type===7?-1:0);
      }
      assert.ok(!replayGame(Chess,c,[c.hint]).isGameOver());
    }
  }
});
test('every mate in two is forced against every defence and has no mate in one',()=>{
  for(const card of deck.filter(c=>c.type===9)){
    const g=new Chess(card.fen);
    assert.ok(!g.moves().some(m=>m.endsWith('#')));
    const next=replayGame(Chess,card,[card.hint]);
    assert.ok(next.moves().length);
    for(const defence of next.moves()){
      next.move(defence);
      const mate=next.moves().find(m=>m.endsWith('#'));
      assert.ok(mate,card.fen);
      next.move(mate);assert.equal(verdict(next,card,3),'won');
      next.undo();next.undo();
    }
  }
});
test('failed positions return, assisted solves never grant clean credit and invalid lines stop',()=>{
  const card=nextExercise({},9,0);
  const log=resultLog({},card,false,false,0);
  assert.notEqual(nextExercise(log,9,1000),card);
  assert.equal(nextExercise(log,9,70000),card);
  assert.equal(resultLog(log,card,true,true,1)[card.fen].cleared,false);
  assert.equal(resultLog(log,card,true,false,1)[card.fen].cleared,true);
  assert.throws(()=>replayGame(Chess,card,['a1a1']));
});
test('a real repetition draw is defensive success only and missing mate expires',()=>{
  const g=new Chess();
  for(let i=0;i<2;i++)for(const move of ['Nf3','Nf6','Ng1','Ng8'])g.move(move);
  assert.equal(verdict(g,deck.find(c=>c.type===7),8),'held');
  assert.equal(verdict(g,deck[0],8),'draw');
  assert.equal(verdict(new Chess(),deck.at(-1),3),'missed');
});

test('skipping never cycles between just the first two positions',()=>{
  const seen=new Set();
  let card;
  for(let i=0;i<150;i++){
    card=nextExercise({},8,0,card);
    assert.equal(card.type,8);
    seen.add(card.fen);
  }
  assert.equal(seen.size,150);
});
