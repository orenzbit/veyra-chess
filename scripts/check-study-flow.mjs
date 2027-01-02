import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Chess} from '../public/vendor/veyra-rules/chess-compat.js';
import {units,decisions,initial,advance,help,restore,streak} from '../dist/src/study-flow.js';
const data=JSON.parse(readFileSync('public/data/repertoire.json'));
test('all families keep every id, every unit has playable decisions',()=>{
 let lines=0,count=0;
 for(const op of data){
   const list=units(op);
   assert.equal(list.length,op.lines.length);
   assert.equal(new Set(list.map(l=>l.id)).size,list.length);
   for(const line of list){
     const steps=decisions(Chess,op,line);
     assert.ok(steps.length,op.id+'/'+line.id);
     for(const [i,s] of steps.entries()){
       assert.equal(s.color,op.color);
       if(i)assert.equal(steps[i-1].reply.after,s.fen);
       count++;
     }
     lines++;
   }
 }
 console.log({families:data.length,lines,count});
});
test('practice waits for acknowledgement, recall always starts at zero',()=>{
 let s=initial();
 for(const phase of ['ready','practice','recall','done']){
   s=advance(s,1);assert.equal(s.phase,phase);assert.equal(s.index,0);
 }
 assert.equal(advance(s,1),s);
});
test('errors, hints, and assisted retries must be recalled without help',()=>{
 let s=help(initial(),'b1c3');
 assert.equal(s.index,0);
 s=advance(advance(advance(s,2),2),2);
 assert.equal(s.phase,'practice');
 s=advance(s,2);
 s=help(help(help(help(s))));
 assert.equal(s.cost,3);assert.equal(s.hint,3);
 s=advance(s,2);assert.deepEqual(s.hard,[0,1]);
 s=advance(help(s,'e2e3'),2);assert.deepEqual(s.hard,[1,0]);
 s=advance(advance(s,2),2);assert.equal(s.phase,'recall');
 s=advance(advance(help(s),2),2);assert.equal(s.phase,'hard');
 s=advance(s,2);assert.equal(s.phase,'recall');
 assert.equal(advance(advance(s,2),2).phase,'done');
});
test('restoration rejects broken indexes and unsupported states',()=>{
 const s=help(initial(),'a2a3');
 assert.deepEqual(restore(JSON.stringify(s),1),s);
 for(const p of [{index:-1},{phase:'done'},{hard:[1]},{phase:'hard',hard:[]},{hint:4},{wrong:'x'}])
   assert.equal(restore(JSON.stringify({...s,...p}),1),null);
 assert.equal(restore('{',1),null);
});
test('daily streak uses distinct local dates',()=>{
 const day=n=>new Date(2026,4,n,14);
 assert.equal(streak([1,1,2,3].map(n=>+day(n)),day(4)),3);
 assert.equal(streak([1,3,5].map(n=>+day(n)),day(5)),1);
});
