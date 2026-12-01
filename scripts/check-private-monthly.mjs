import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { openPrivateStore, tick, readArchive } from './private-monthly/store.mjs';
import { israelMonth, importBatch } from './private-monthly/games.mjs';
import { baseline, compare, train } from './private-monthly/quality.mjs';
import { weaknessMilestone,mateOpportunity } from './private-monthly/milestones.mjs';
import { collect } from './private-monthly/collect.mjs';
import { chooseOrenPlusMove } from '../dist/src/oren-plus.js';
import { createEngine } from './review-benchmark.mjs';
import { Chess } from '../public/vendor/veyra-rules/chess-compat.js';

const fakeBuild=({month,training})=>({candidate:{month,count:training.length},report:{approved:true},detail:{}});
if(process.argv[2]==='worker'){
  const db=openPrivateStore(process.argv[3]);
  try {tick(db,{now:'2026-05-01T06:00:00Z',build:fakeBuild});} finally {db.close();}
} else {
 const directory=mkdtempSync(join(tmpdir(),'veyra-monthly-')), file=join(directory,'local.sqlite');
 const db=openPrivateStore(file);
 try {
  const trainFixture = games => train(games, '2026-05', 30);
  assert.throws(() => trainFixture([]), /אין משחקים לאימון/);
  const game = { time: Date.UTC(2026, 4, 1), plies: 2, decisions: [] };
  assert.throws(() => trainFixture([game]), /אין מהלכים לאימון/);
  game.decisions.push({ fen: new Chess().fen(), uci: 'e2e4', san: 'e4' });
  const { styleProfile } = trainFixture([game]);
  assert.equal(styleProfile.games, 1);
  assert.equal(styleProfile.averagePlies, 2);
  assert.equal(styleProfile.castleRate, 0);
  assert.equal(styleProfile.checksPer100, 0);
  console.log('PASS empty training inputs rejected and single-game rates preserved');

  const add=(month,count,rating=900)=>{
    const insert=db.prepare("INSERT INTO games VALUES (?,'train',?,?,?)");
    for(let i=0;i<count;i++){
      const id=month+'-'+i;
      insert.run(id,month,Date.parse(month+'-15T12:00:00Z'),JSON.stringify({decisions:[],plies:0}));
      db.prepare("INSERT INTO ratings VALUES (?,?,'blitz',?)").run(id,month,rating);
    }
  };
  const first='2026-03-31T20:59:59Z', next='2026-03-31T21:00:00Z';
  assert.equal(israelMonth(first),'2026-03'); assert.equal(israelMonth(next),'2026-04');
  assert.equal(israelMonth('2026-10-31T21:59:59Z'),'2026-10'); assert.equal(israelMonth('2026-10-31T22:00:00Z'),'2026-11');
  add('2026-01',7);add('2026-02',13);add('2026-03',20);
  const run=tick(db,{now:first,build:fakeBuild});
  assert.deepEqual(run.map(r=>r.status),['insufficient','approved']);
  const before=readArchive(db,'2026-02');
  const failure=tick(db,{now:next,build:fakeBuild,beforeCommit(){throw Error('simulated write failure');}});
  assert.equal(failure[0].status,'failed');assert.equal(readArchive(db,'2026-03'),null);
  assert.deepEqual(readArchive(db,'2026-02'),before);
  assert.equal(tick(db,{now:next,build:fakeBuild})[0].status,'approved');
  assert.deepEqual(tick(db,{now:next,build:fakeBuild}),[]);
  add('2026-04',20,1000);
  const workers=[1,2].map(()=>spawn(process.execPath,[fileURLToPath(import.meta.url),'worker',file],{stdio:'inherit'}));
  const exits=await Promise.all(workers.map(c=>once(c,'exit')));assert(exits.every(([code])=>code===0));
  assert.equal(db.prepare('SELECT count(*) AS n FROM versions').get().n,3);
  const april=JSON.parse(db.prepare("SELECT detail FROM runs WHERE month='2026-04'").get().detail);
  assert.deepEqual(april.special,{speed:'blitz',gain:100,before:20,after:20});
  add('2026-05',20);
  assert.equal(tick(db,{now:'2026-06-01T07:00:00Z',build:()=>({report:{approved:false,reasons:['test']}})})[0].status,'rejected');
  assert.equal(readArchive(db,'2026-05'),null);
  assert.deepEqual(readArchive(db,'2026-02'),before);
  console.log('PASS timezone boundaries, ordered catch-up, accumulation, failed commit, retry, two processes, rating milestone, frozen archive, rejection');

  const pgn='[Event "Live Chess"]\n[Date "2026.06.01"]\n[UTCDate "2026.06.01"]\n[UTCTime "12:00:00"]\n[White "orenzbit"]\n[Black "example"]\n[Link "https://www.chess.com/game/live/991223344"]\n\n1. e4 e5 2. Nf3 Nc6 *';
  const url='https://api.chess.com/pub/player/orenzbit/games/2026/06';
  const deps={fetchImpl:async u=>new Response(JSON.stringify(u.endsWith('/archives')?{archives:[url]}:{games:[{pgn,rated:true,rules:'chess',time_class:'blitz',end_time:1780315300,white:{username:'orenzbit',rating:1000}}]}))};
  const calls=()=>db.prepare("SELECT count(*) AS n FROM games WHERE id='chesscom:991223344'").get().n;
  await collect(db,'2026-06-04',deps);await collect(db,'2026-06-04',deps);importBatch(db,pgn);
  assert.equal(calls(),1);
  const many=db.prepare("SELECT data FROM games WHERE id='chesscom:991223344'").get();
  assert.equal(JSON.parse(many.data).decisions[0].uci,'e2e4');
  console.log('PASS hourly collection with simulated API, rated metadata and duplicate local import');

  const mateFen='7k/5Q2/6K1/8/8/8/8/8 w - - 0 1';
  const moves=new Chess(mateFen).moves({verbose:true});
  const miss={fen:mateFen,san:moves.find(m=>!m.san.endsWith('#')).san};
  const hit={fen:mateFen,san:moves.find(m=>m.san.endsWith('#')).san};
  assert.deepEqual(mateOpportunity([miss,miss],new Map()),{opportunity:true,error:true});
  for (const month of ['2026-07','2026-08']) for(let i=0;i<20;i++){
    const id='mate-'+month+'-'+i, missed=i<(month==='2026-07'?7:4);
    db.prepare("INSERT INTO games VALUES (?,'train',?,0,?)").run(id,month,JSON.stringify({decisions:[missed?miss:hit]}));
    db.prepare("INSERT INTO speeds VALUES (?,'blitz')").run(id);
  }
  const milestone=weaknessMilestone(db,'2026-07','2026-08');
  assert.equal(milestone.kind,'missed-mate-in-one');assert(Math.abs(milestone.drop-15)<1e-8);
  assert.deepEqual(weaknessMilestone(db,'2026-07','2026-08'),milestone);
  console.log('PASS predefined mate-in-one weakness, 20 unique opportunity games per period, exact 15-point boundary');
  const active=baseline();const hist=new Chess();hist.move('e4');const start=new Chess().fen();
  const move='e2e4';const candidate=structuredClone(active);
  candidate.positionBook[start.split(' ').slice(0,4).join(' ')]=[{uci:move,san:'e4',weight:1,count:20}];
  const decisions=[];
  for(let i=0;i<15;i++) decisions.push({fen:i%3===2?hist.fen():start,uci:i%3===2?'e7e5':move,phase:['opening','middle','end'][i%3]});
  const games=Array.from({length:60},()=>({decisions}));
  const up=compare(active,candidate,games);
  assert.equal(up.approved,true,JSON.stringify(up));
  assert.equal(compare(candidate,active,games).approved,false);
  assert.equal(compare(active,candidate,games.slice(0,5)).approved,false);
  assert.equal(compare(active,candidate,games.map(g=>({decisions:g.decisions.filter(d=>d.phase!=='end')}))).approved,false);
  console.log('PASS live probability, positive/negative controls, minimum games, missing phase gate');
  const queenFen='6k1/p7/8/8/3Q4/8/6K1/8 w - - 0 1';
  const queenKey=queenFen.split(' ').slice(0,4).join(' ');
  const imitation=baseline();
  const engine=await createEngine(process.cwd());
  const analyze=(fen,afterFen,mover)=>engine({id:'plus',fen,afterFen,mover});
  imitation.positionBook[queenKey]=[{uci:'d4g7',san:'Qg7+',weight:1,count:1}];
  const safer=await chooseOrenPlusMove(queenFen,imitation,Chess,analyze,()=>0);
  assert.equal(safer.source,'engine');
  const better=new Chess(queenFen).move(safer);
  assert.notEqual(better.lan,'d4g7');
  imitation.positionBook[queenKey]=[{uci:better.lan,san:better.san,weight:1,count:1}];
  assert.equal((await chooseOrenPlusMove(queenFen,imitation,Chess,analyze,()=>0)).source,'book');
  console.log('PASS Plus corrects a queen blunder and preserves the sound style move with the real WASM engine');
 } finally {db.close();rmSync(directory,{recursive:true,force:true});}
}
