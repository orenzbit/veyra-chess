import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Chess} from '../rules-src/chess-compat.mjs';
import {createEngine} from './review-benchmark.mjs';
import {historicalReplies,trapCandidate,investigateTrap} from '../dist/src/practical-trap.js';

const bytes=readFileSync('public/data/move-replies.json');
const sample=JSON.parse(bytes);
const audit=JSON.parse(readFileSync('docs/evidence/move-audit.json'));
const position=c=>c.fen().split(' ').slice(0,4).join(' ');
test('all retained positions have legal counts, known provenance and the audited digest',()=>{
 assert.equal(createHash('sha256').update(bytes).digest('hex'),audit.sha256);
 assert.equal(Object.keys(sample.positions).length,506);
 for(const key in sample.positions)assert.ok(historicalReplies(Chess,key+' 0 1',sample),key);
 const c=new Chess();
 c.move('e4');
 const found=historicalReplies(Chess,c.fen(),sample);
 assert.equal(found.total,854);
 assert.equal(found.counts.e7e5,452);
 assert.equal(historicalReplies(Chess,c.fen(),JSON.parse(readFileSync('public/data/championship-replies.json'))),null);
 assert.equal(historicalReplies(Chess,c.fen().replace(' b ',' w '),sample),null);
 assert.equal(historicalReplies(Chess,c.fen().replace('KQkq','Kq'),sample),null);
 for(const data of [{e7e5:4},{e7e5:6,e2e4:9},{e7e5:1300},{e7e5:9.2}])
   assert.equal(historicalReplies(Chess,c.fen(),{...sample,positions:{[position(c)]:data}}),null);
});
test('synthetic scores and counts isolate the minimum evidence for a quiet bait',()=>{
 const c=new Chess();
 c.move('e4');c.move('d5');
 const fen=c.fen();
 const rows=()=>c.moves({verbose:true}).map(m=>({pv:[m.from+m.to],depth:5,score:0}));
 const roots=rows();
 roots.find(r=>r.pv[0]==='b1c3').score=20;
 roots.find(r=>r.pv[0]==='a2a3').score=15;
 c.move('Qf3');
 const replies=rows();
 const bait=replies.find(r=>r.pv[0]==='a7a6');
 bait.score=250;bait.pv.push('f3f7');
 const check=(n,total)=>trapCandidate(Chess,fen,'d1f3',roots,replies,
   {...sample,positions:{[position(c)]:{a7a6:n,d5e4:total-n}}});
 assert.equal(trapCandidate(Chess,fen,'d1f3',roots,replies),null);
 assert.equal(check(2,10),null);
 assert.equal(check(3,9),null);
 assert.equal(check(3,31),null);
 assert.equal(check(3,10)?.bait,'a6');
 assert.equal(check(3,10)?.punishment,'Qxf7+');
 bait.score=50;
 assert.equal(check(9,10),null);
});
test('WASM agrees at two depths, accepts several defenses and rejects an ordinary opening',async()=>{
 const engine=await createEngine(process.cwd());
 let id=0;
 const ask=req=>engine({...req,id:++id});
 const fen='K7/1n6/4k3/6R1/8/5r2/1B6/8 w - - 0 1';
 const r=await investigateTrap(Chess,ask,fen,'a8b8',sample);
 assert.equal(r.rank,5);
 assert.equal(r.bait,'Rf8+');
 assert.equal(r.punishment,'Kxb7');
 assert.ok(r.safe.includes('Na5')&&r.safe.length>1);
 assert.equal(r.evidence,null);
 assert.equal(await investigateTrap(Chess,ask,new Chess().fen(),'e2e4',sample),null);
});
