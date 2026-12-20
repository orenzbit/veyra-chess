import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from '../rules-src/chess-compat.mjs';
import { cachedReview, confirmedDnaSave } from '../dist/src/dna-shared.js';
import { DNA_ENGINE_VERSION as version, DNA_ANALYSIS_SCHEMA_VERSION as schema } from '../dist/src/chess-dna.js';
import { executeFastDnaScan, DnaPositionEvalCache, DnaWorkerPool } from '../dist/src/dna-fast-scan.js';
test('no phantom confirmation after a failed save or a mismatched report',()=>{
  const res={ok:true,data:{saved:true,ok:true,reportId:'one',engineVersion:version,analysisSchemaVersion:schema}};
  assert.ok(confirmedDnaSave(res,'one')); assert.ok(confirmedDnaSave(res));
  assert.ok(!confirmedDnaSave(res,'two'));
  for(const bad of [{ok:false,data:res.data},{ok:true,data:{}},{ok:true,data:{...res.data,saved:false}}])
    assert.ok(!confirmedDnaSave(bad,'one'));
});
test('cache validates schema, engine, played move and length',()=>{
  const c=new Chess(); c.move('e4');
  const history=c.history({verbose:true});
  const row={fingerprint:'a',engine_version:version,analysis_schema_version:schema,game_json:{analysis:{moves:[{index:0,playedUci:'e2e4',classification:'book',whiteChanceBefore:50,whiteChanceAfter:50,bestScore:0,afterScore:0}]}}};
  assert.ok(cachedReview(row,'a',history));
  for(const diff of [{engine_version:'old'},{analysis_schema_version:schema+1},{fingerprint:'b'}])assert.equal(cachedReview({...row,...diff},'a',history),null);
  assert.equal(cachedReview(row,'a',[]),null);
  row.game_json.analysis.moves[0].playedUci='a2a3';assert.equal(cachedReview(row,'a',history),null);
});
test('full FEN clock, coalescing and recovery after rejection',async()=>{
  const c=new DnaPositionEvalCache(), fen=new Chess().fen();
  c.set(fen,{score:4});assert.equal(c.get(fen.replace('0 1','1 1')),undefined);
  let count=0;
  const call=()=>c.analyzeOnce('position',async()=>{count++;throw Error('offline')});
  await Promise.allSettled([call(),call()]);assert.equal(count,1);
  assert.equal(await c.analyzeOnce('position',async()=>7),7);
});
test('terminate rejects startup without waiting for timeout',{timeout:500},async()=>{
  const original=globalThis.Worker;
  try{
    globalThis.Worker=class extends EventTarget{terminate(){}};
    const pool=new DnaWorkerPool(1);
    const init=pool.init();pool.terminateAll();await assert.rejects(init,/בוטל/);
  }finally{globalThis.Worker=original;}
});
test('account change stops queued requests and retry uses existing game records',async()=>{
  const identified=Array.from({length:5},(_,fingerprint)=>({fingerprint,date:'new'}));
  const cached=new Map(identified.map(g=>[g.fingerprint,{date:'old',analysis:{moves:[],summary:{}}}]));
  let writes=0, owner=true, done=0;
  const args={identified,cached,setProgress:p=>done=p.done,setStatus(){},buildSaveGamePayload:g=>g,
    assertSameOwner(){if(!owner)throw Error('owner changed')},
    dnaRequest:async()=>{writes++;owner=false;return {ok:true}}};
  await assert.rejects(executeFastDnaScan(args),/owner changed/);
  assert.equal(writes,1); assert.equal(done,5);
  owner=true;for(const v of cached.values())v.date='new';
  assert.equal((await executeFastDnaScan(args)).reusedCount,5); assert.equal(writes,1);
});
import { reviewPoint, chartArea } from '../dist/src/review-chart.js';
import { mateDistance, reviewScoreText } from '../dist/src/review-metrics.js';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
test('bundled WASM counts plies down to actual checkmate on both sides',async()=>{
  const context=vm.createContext({WebAssembly,TextEncoder,TextDecoder,Uint8Array,performance});
  vm.runInContext(readFileSync('public/vendor/wasm-engine.js','utf8'),context);
  const engine=await context.WasmEngine.load(readFileSync('public/vendor/chessy-ai-fast.wasm'));
  const square=i=>'abcdefgh'[i%8]+(8-Math.floor(i/8));
  for(const [fen,expected,sign] of [
    ['7k/8/5K2/8/8/8/4Q3/8 w - - 0 1',3,1],
    ['7k/8/3K4/8/8/8/4Q3/8 b - - 0 1',8,1],
    ['7K/8/3k4/8/8/8/4q3/8 w - - 0 1',8,-1],
  ]){
    const c=new Chess(fen);
    for(let left=expected;left>0;left--){
      const r=engine.search(c.fen(),{maxDepth:16,nodeLimit:250000,timeMs:0,quiesce:true});
      assert.equal(r.stopReason,'mate');
      assert.equal(r.score,sign*(1_000_000-left));
      assert.equal(mateDistance(r.score),Math.ceil(left/2));
      assert.ok(c.move({from:square(r.move.from),to:square(r.move.to)}));
    }
    assert.ok(c.isCheckmate());
  }
});
test('no distance from legacy sentinel, final mate or partial gaps',()=>{
  for(const cp of [null,Infinity,0,90000,-99999,1000000,999999.5])assert.equal(mateDistance(cp),null);
  assert.equal(reviewScoreText(-999995),'מט ב־3 לשחור');
  assert.equal(reviewScoreText(999996,'en'),'White mates in 2');
  const move={before:'7k/8/5K2/8/8/8/4Q3/8 w - - 0 34',san:'Qe7'};
  assert.equal(reviewPoint(move,null,0).y,null);
  assert.equal(reviewPoint(move,{afterScore:91},0).turn,'34. Qe7');
  assert.equal(reviewPoint({san:'Qh4#',color:'b'},{afterScore:0},3).score,'שחור נתן מט');
  assert.equal(chartArea([{y:25},{y:null},{y:65}]).match(/M/g).length,2);
});
import {checkDecision,decisionHints} from '../dist/src/decision.js';
import {courseSource,analyzeCourseGame} from '../dist/src/course-game-analysis.js';
import {cohortMistakes} from '../dist/src/bot-courses.js';
import {trapCandidate} from '../dist/src/practical-trap.js';
import {chooseBotMoveTimed} from '../dist/src/bot-engine.js';

test('decision branches, legal counter and evidence failure',async()=>{
  const start=new Chess().fen(),target='e2e4';
  const mock=async()=>({bestScore:30,afterScore:22,whiteChanceBest:53,whiteChanceAfter:52,bestUci:target,afterBestUci:'e7e5'});
  const hints=decisionHints(Chess,start,target);
  assert.equal(hints.length,2);assert.match(hints[0],/רגלי.*e2/);assert.ok(!hints[0].includes('e4'));assert.ok(hints[1].includes('e4'));
  const good=await checkDecision(Chess,mock,start,target,target);
  assert.equal(good.kind,'correct');assert.equal(good.line,'e4 e5');
  assert.equal((await checkDecision(Chess,mock,start,'d2d4',target)).kind,'alternative');
  const bad=await checkDecision(Chess,async()=>({...await mock(),afterScore:-230,whiteChanceAfter:30}),start,'f2f3',target);
  assert.equal(bad.kind,'mistake');assert.equal(bad.move.fenBefore,start);assert.equal(bad.reply.san,'e5');
  await assert.rejects(checkDecision(Chess,async()=>({...await mock(),afterBestUci:'a1a8'}),start,target,target));
  await assert.rejects(checkDecision(Chess,async()=>{throw Error('offline');},start,target,target));
  await assert.rejects(checkDecision(Chess,mock,start,'a1a8',target));
});
test('identity, game counts and holdout isolation',()=>{
  const g={playerColor:'black',pgn:'[White "Other"]\n[Black "User"]\n[ECO "C40"]\n\n1. e4 e5 *'};
  assert.equal(courseSource(g,'user').opponent,'Other');
  assert.equal(courseSource(g,'Other'),null);
  assert.equal(courseSource({...g,playerColor:'?'},'user'),null);
  assert.deepEqual(analyzeCourseGame({...g,analysis:{moves:[{index:0},{index:1,playedUci:'a7a5'}]}},Chess).opportunities,[]);
  const tag='endgame-conversion',games=Array.from({length:8},(_,i)=>({id:'g'+i,speed:'blitz',split:'train',playedAt:'2026-01-10',opportunities:[tag],errors:i<3?[tag]:[]}));
  assert.equal(cohortMistakes(games,tag).errorGames,3);
  games[7].split='final';
  assert.equal(cohortMistakes(games.concat(games),tag).errorGames,0);
});
test('trap gate with synthetic scores, multiple defences, no intent from rank alone',()=>{
  const c=new Chess();c.move('e4');c.move('d5');
  const fen=c.fen();
  const roots=()=>c.moves({verbose:true}).map(m=>({pv:[m.from+m.to],depth:5,score:0}));
  const first=roots();first.find(r=>r.pv[0]==='b1c3').score=20;first.find(r=>r.pv[0]==='a2a3').score=15;
  c.move('Qf3');const replies=roots();
  const run=()=>trapCandidate(Chess,fen,'d1f3',first,replies);
  assert.equal(run(),null);
  const take=replies.find(x=>x.pv[0]==='d5e4');
  take.score=250;take.pv.push('f3f7');
  assert.ok(run().safe.length>1);assert.equal(run().punishment,'Qxf7+');
  first.find(r=>r.pv[0]==='b1c3').score=0;assert.equal(run(),null);
  first.find(r=>r.pv[0]==='b1c3').score=20;take.pv[1]='a1a8';assert.equal(run(),null);
});
test('enhanced bots respect terminal draws even with legal moves and search cap 4',()=>{
  for(const fen of ['8/8/8/8/8/8/4K3/7k w - - 0 1','8/8/8/8/8/8/R3K3/7k w - - 100 51','7k/5K2/6Q1/8/8/8/8/8 b - - 0 1']){
    const c=new Chess(fen);
    assert.ok(c.isDraw());
    assert.equal(chooseBotMoveTimed(c,{elo:2800,searchDepthCap:4},Chess,{enhancedStrength:true}).move,null);
  }
});

import {createEngine} from './review-benchmark.mjs';
import {investigateTrap} from '../dist/src/practical-trap.js';
test('WASM excludes a routine recapture after 1.e4 a6 2.Bxa6',async()=>{
  const engine=await createEngine(process.cwd());let id=0;
  const c=new Chess();c.move('e4');
  assert.equal(await investigateTrap(Chess,r=>engine({...r,id:++id}),c.fen(),'a7a6'),null);
});
