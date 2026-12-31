import assert from 'node:assert/strict';
import test from 'node:test';
import { Chess } from '../public/vendor/veyra-rules/chess-compat.js';
import { squares,round,answer,passed,phase,ideas,memory,calculationPositions,replay,firstMiss,differences,pieces } from '../dist/src/vision-training.js';

test('board geometry in either orientation',()=>{
  for(let i=0;i<64;i++){
    assert.equal(squares[i],String.fromCharCode(97+i%8)+(8-Math.floor(i/8)));
    assert.equal(squares[63-i],String.fromCharCode(104-i%8)+(1+Math.floor(i/8)));
  }
});
for(const mistakes of [0,1,64]) test('round, double-click, review, reload, '+mistakes+' wrong',()=>{
  let r=round();
  assert.deepEqual(new Set(r.order),new Set(squares));
  for(let i=0;i<100;i++){
    if(i===99) r=JSON.parse(JSON.stringify(r));
    const sq=i<mistakes?r.order[(i+1)%64]:r.order[i];
    r=answer(r,sq);
    assert.equal(answer(r,sq),r);
    assert.equal(r.count,i+1);
    if(i<99) assert.equal(passed(r),false);
    r={...r,clicked:''};
  }
  assert.equal(r.order.length,100);
  assert.equal(r.score,100-mistakes);
  assert.equal(passed(r),mistakes===0);
  if(mistakes===1) assert.ok(r.order.slice(64).filter(s=>s===r.order[0]).length>=18);
  assert.equal(answer(r,'a1'),r);
});
test('absolute deadlines survive hidden tabs, reloads and exact boundary',()=>{
  const timing=[1000,10,30];
  for(const [now,step,seconds] of [[1000,'watch',10],[10999,'watch',1],[11000,'place',30],[40999,'place',1],[41000,'done',0],[99000,'done',0]])
    assert.deepEqual(phase(...JSON.parse(JSON.stringify(timing)),now),{step,seconds});
});
test('memory positions, missing, extra and colour/type errors',()=>{
  memory.forEach((fen,i)=>{
    const b=pieces(new Chess(fen));
    assert.equal(Object.keys(b).length,i+3);
    assert.deepEqual(differences(b,{...b}),[]);
    const king=Object.keys(b).find(sq=>b[sq]==='wk');
    const empty=squares.find(sq=>!b[sq]);
    for(const other of ['bk','wq',undefined]) assert.deepEqual(differences(b,{...b,[king]:other}),[king]);
    assert.deepEqual(differences(b,{...b,[empty]:'wp'}),[empty]);
  });
});
test('all idea sequences replay legally and missed changes are identified',()=>{
  for(const card of ideas){
    assert.ok(card.targets.every(s=>squares.includes(s)));
    const result=replay(Chess,card.fen,card.line);
    assert.equal(result.illegal,-1);
    const game=new Chess(card.fen);
    for(const san of result.names) game.move(san);
    assert.deepEqual(result.frames.at(-1),pieces(game));
    assert.equal(firstMiss(result.frames,result.frames.at(-1)).sq,undefined);
    const changed=differences(result.frames.at(-2),result.frames.at(-1))[0];
    assert.equal(firstMiss(result.frames,{...result.frames.at(-1),[changed]:'wrong'}).ply,5);
  }
});
test('illegal move stops at first error, alternatives legal, special moves',()=>{
  const [castle,ep,promo]=calculationPositions.slice(-3);
  assert.equal(replay(Chess,castle,['e1g1','e8e6']).illegal,1);
  assert.equal(replay(Chess,castle,['e1d1']).illegal,-1);
  assert.equal(replay(Chess,castle,['e1g1']).frames.at(-1).f1,'wr');
  const b=replay(Chess,ep,['e5d6']).frames.at(-1);
  assert.equal(b.d5,undefined);
  assert.equal(b.d6,'wp');
  for(const p of 'qrbn') assert.equal(replay(Chess,promo,['a7a8'+p]).frames.at(-1).a8,'w'+p);
});
test('both loose-piece answers lack black defenders',()=>{
  const card=ideas.find(i=>i.type===1);
  for(const target of card.targets) {
    // Give the candidate square to White and ask if Black can capture on it.
    const rows=card.fen.split(' ')[0].split('/');
    const rank=8-Number(target[1]);
    rows[rank]=rows[rank].replace(/[rb]/,'P');
    const probe=new Chess(rows.join('/')+' b - - 0 1');
    assert.equal(probe.moves({verbose:true}).some(m=>m.to===target),false);
  }
});
