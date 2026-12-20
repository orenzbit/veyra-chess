import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Chess} from '../rules-src/chess-compat.mjs';
import {readFileSync} from 'node:fs';
import {branches,guidance,replay,replies,NAJDORF,transferQuestion} from '../dist/src/opening-path.js';
const data=file=>JSON.parse(readFileSync('public/data/'+file+'.json'));
const catalog=data('repertoire'), sample=data('championship-replies');
const op=catalog.find(o=>o.id==='sicilian'), root=op.lines.find(l=>l.id==='najdorf-variation');
test('all selectable lines preserve their prefix and replay legally',()=>{
 let lines=0;
 for(const o of catalog)for(const l of o.lines){
  const routes=branches(o,l),prefix=l.moves.map(m=>m[0]);
  assert.ok(routes.length);
  for(const r of routes)assert.deepEqual(r.san.slice(0,prefix.length),prefix);
  assert.equal(replay(Chess,prefix).length,prefix.length);
  lines++;
 }
 console.log(catalog.length,lines);
 assert.throws(()=>replay(Chess,['e4','e4']));
});
test('Najdorf includes long continuations for ten sixth moves, each step has two hints',()=>{
 const paths=branches(op,root);
 assert.equal(paths.length,22);
 assert.equal(new Set(paths.map(p=>transferQuestion(p.san))).size,22);
 const deep=new Set();
 for(const path of paths){
  assert.ok(path.san.length>=20);
  assert.ok(transferQuestion(path.san)?.endsWith('?'));
  deep.add(path.san[10]);
  replay(Chess,path.san).forEach((step,i)=>{
   const guide=guidance(Chess,step,true,i);
   assert.equal(guide.hints.length,2);
   assert.ok(guide.hints[0].includes(step.from));
   assert.ok(!JSON.stringify(guide).includes('undefined'));
   assert.ok(guide.hints[1].includes(step.san));
  });
 }
 assert.equal(deep.size,10);
 console.log(paths.length,deep);
});
test('all counted replies are legal. A missing, corrupt or small sample is withheld',()=>{
 for(const k of Object.keys(sample.positions))assert.ok(replies(Chess,k+' 0 1',sample),k);
 const fen=replay(Chess,NAJDORF.split(' ')).at(-1).after, key=fen.split(' ').slice(0,4).join(' ');
 const result=replies(Chess,fen,sample);
 assert.equal(result.total,32);
 assert.deepEqual(result.moves[0],['Be2',14]);
 for(const counts of [{e4:6},{Be2:4},{Be2:10,Bg5:-2},{Be2:950},{}])
   assert.equal(replies(Chess,fen,{...sample,positions:{[key]:counts}}),null);
 assert.equal(replies(Chess,fen,null),null);
});
