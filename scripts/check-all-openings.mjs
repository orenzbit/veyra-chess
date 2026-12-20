import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Chess} from '../rules-src/chess-compat.mjs';
import {branches,transferTask,replay,guidance,transferQuestion} from '../dist/src/opening-path.js';
import {practiceLines} from '../dist/src/opening-practice-data.js';

const catalog=JSON.parse(readFileSync('public/data/repertoire.json'));
const audit=JSON.parse(readFileSync('docs/evidence/opening-practice.json'));
test('the generated extensions correspond to this repertoire and WASM engine',()=>{
 for(const [path,digest] of Object.entries(audit.sha256)){
   assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'),digest);
 }
 assert.equal(Object.keys(practiceLines).length,audit.prefixes);
});
test('all opening selections lead to playable, explained continuations or a verified game end',()=>{
 const seen=new Set();
 let count=0,terminal=0,drills=0,engine=0,strategic=0;
 for(const op of catalog)for(const line of op.lines){
   const prefix=line.moves.map(m=>m[0]);
   const routes=branches(op,line,practiceLines);
   assert.ok(routes.length&&Object.hasOwn(practiceLines,prefix.join(' ')));
   count++;
   for(const r of routes){
     assert.deepEqual(r.san.slice(0,prefix.length),prefix);
     const key=r.san.join(' ');
     if(seen.has(key))continue;
     seen.add(key);
     const steps=replay(Chess,r.san);
     const task=transferTask(Chess,steps);
     if(task.terminal){
       terminal++;
       assert.ok(new Chess(steps.at(-1).after).isGameOver());
     }else{
       assert.ok(steps.length>=20,key);
       assert.ok(task.accepted.length&&task.accepted.includes(task.sample.uci));
       assert.ok(task.question.endsWith('?'));
       drills++;
     }
     if(transferQuestion(r.san))strategic++;
     else if(!task.terminal){
       engine++;
       assert.ok(steps.length-r.engineStart>=6,key);
     }
     for(const [i,step] of steps.entries()){
       const g=guidance(Chess,step,!!transferQuestion(r.san),i);
       assert.ok(g.reason&&g.question.endsWith('?')&&!JSON.stringify(g).includes('undefined'),key);
       assert.ok(g.hints.length===2&&g.hints[0].includes(step.from)&&g.hints[1].includes(step.san));
     }
   }
 }
 console.log({openings:catalog.length,lines:count,unique:seen.size,terminal,drills,engine,strategic});
 assert.equal(count,1822);
 assert.equal(catalog.length,77);
 assert.equal(strategic,22);
});
test('all legal checking moves qualify for a checking exercise, with no quiet false positives',()=>{
 const c=new Chess('k7/8/8/6Q1/8/8/4K3/8 w - - 0 1');
 const task=transferTask(Chess,[{after:c.fen(),to:'a8'}]);
 assert.ok(task.accepted.length>1);
 assert.deepEqual(task.accepted,c.moves({verbose:true}).filter(m=>/[+#]$/.test(m.san)).map(m=>m.from+m.to));
});
