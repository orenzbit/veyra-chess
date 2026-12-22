import {prepareDailyCache,cachedReview} from '../dist/src/dna-shared.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {run,makeBoardState,openings} from './background-analysis.mjs';
import {DnaWorkerPool} from '../dist/src/dna-fast-scan.js';
import {analyzeGameMoves} from '../dist/src/review-metrics.js';
import {Chess} from '../public/vendor/veyra-rules/chess-compat.js';
import {courseGameSplit} from '../dist/src/course-game-identity.js';
const game={playedAt:'2026-02-01T12:00:00Z',moveCount:9,source:'chesscom',playerColor:'white',date:'2026-02-01',timeClass:'blitz',
pgn:'[White "Tester"]\n[Black "Other"]\n[TimeControl "180"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3 O-O 9. h3 Nb8 1-0'};
for(let i=1;i<=100;i++){game.id='chesscom:'+i;if(courseGameSplit(game)==='train')break;}
const games=[],reports=[];
const config={now:Date.parse('2026-02-02T03:17Z'),owner:crypto.randomUUID(),provider:game.source,username:'Tester',archive:async()=>({games:[game]}),
 db:async(path,opts)=>{
  const table=path.startsWith('user_chess_dna_games?')?games:reports;
  if(opts?.body){const [row]=JSON.parse(opts.body);assert.equal(row.user_id,config.owner);table.unshift(row);}
  else assert.ok(path.includes('user_id=eq.'+config.owner));
  return structuredClone(table);
 }};
test('reject invalid owner',()=>assert.rejects(run({...config,owner:'bad'}),/configuration/));
test('reject incomplete archive',()=>assert.rejects(run({...config,archive:async()=>({incomplete:true})}),/Incomplete/));
test('storage failure',()=>assert.rejects(run({...config,db:async()=>{throw Error()}}),/storage/));
test('WASM, report validation, sequential comparison and reuse',async()=>{
 const start=performance.now();
 const cold=await run(config);
 assert.equal(cold.analyzedCount,1);
 assert.equal(reports.length,1);
 const hist=makeBoardState(game.pgn).hist;
 const row=games[0], key=row.fingerprint;
 assert.deepEqual(cachedReview(row,key,hist),cold.analyzed[0].analysis.moves);
 for(const bad of [{...row,engine_version:"old"},{...row,fingerprint:"wrong"},{...row,analysis_schema_version:0}])assert.equal(cachedReview(bad,key,hist),null);
 assert.equal(cachedReview(row,key,hist.slice(1)),null);
 assert.equal(cachedReview(row,key,hist.toReversed()),null);
 const mid=performance.now();
 const warm=await run(config);
 console.log('cold/warm ms',Math.round(mid-start),Math.round(performance.now()-mid));
 assert.equal(warm.reusedCount,1);
 assert.equal(games.length,1);
 assert.equal(reports.length,1);
 const pool=new DnaWorkerPool(1);
 try{
  const [analyzePosition]=await pool.init();
  const rows=await analyzeGameMoves(makeBoardState(game.pgn).hist,{Chess,analyzePosition,openingLines:await openings()});
  assert.deepEqual(cold.analyzed[0].analysis.moves,rows.map(r=>({...r,clockSeconds:null})));
 }finally{pool.terminateAll();}
});
test('Chess.com partial archive never publishes a report',async t=>{
 const archives=['https://api.chess.com/a','https://api.chess.com/b'];
 t.mock.method(globalThis,'fetch',async url=>{
   if(url.endsWith('/archives')) return Response.json({archives});
   if(url.endsWith('/a')) return new Response('',{status:503});
   return Response.json({games:[{pgn:game.pgn,time_class:'blitz',end_time:1769904000}]});
 });
 await assert.rejects(run({...config,archive:undefined}),/Incomplete archive/);
});
test('Lichess service failure stops before database access',async t=>{
 t.mock.method(globalThis,'fetch',async()=>new Response('',{status:429}));
 let calls=0;
 await assert.rejects(run({...config,provider:'lichess',archive:undefined,db:()=>calls++}));
 assert.equal(calls,0);
});
test('daily selection uses the eight longest eligible games',async()=>{
 const {dailyBatch}=await import('../dist/src/daily-review.js');
 const games=Array.from({length:10},(_,i)=>({moveCount:i+9,playedAt:new Date(2026,1,1,i).toISOString()}));
 assert.deepEqual(dailyBatch(games).map(g=>g.moveCount),[11,12,13,14,15,16,17,18]);
});
test('daily cache batches missing games and matches out-of-order results',async()=>{
 const batch=['a','b','c'].map(pgn=>({pgn,id:pgn}));
 const saved=[{...batch[0],moves:[{}],summary:{}}];
 const calls=[];
 const request=async url=>{
   calls.push(new URL(url,'https://example.org').searchParams.get('fingerprints'));
   return {ok:true,data:{games:[{fingerprint:'c'},{fingerprint:'b'}]}};
 };
 const hits=await prepareDailyCache(batch,saved,x=>x,request,()=>true);
 assert.deepEqual(calls,['b,c']);
 assert.equal(hits.size,2);
 assert.equal(hits.get(batch[1]).row.fingerprint,'b');
});
test('daily cache discards a response after account change',async()=>{
 let current=true;
 const request=async()=>{current=false;return {ok:true,data:{games:[{fingerprint:'a'}]}}};
 const hits=await prepareDailyCache([{pgn:'a'}],[],x=>x,request,()=>current);
 assert.equal(current,false);
 assert.equal(hits.size,0);
});
test('daily cache falls back offline',async()=>{
 const hits=await prepareDailyCache([{pgn:'a'}],[],x=>x,async()=>{throw Error('offline')},()=>true);
 assert.equal(hits.size,0);
});
test('job accepts only a valid signed main workflow identity',async t=>{
 const previous=process.env.SUPABASE_URL;
 process.env.SUPABASE_URL='https://test-project.supabase.co/';
 t.after(()=>{
   if(previous===undefined)delete process.env.SUPABASE_URL;
   else process.env.SUPABASE_URL=previous;
 });
 const {verifiedJob,handler}=await import('./dna-job-handler.mjs');
 const {generateKeyPairSync,sign}=await import('node:crypto');
 const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const keys=async()=>[{...publicKey.export({format:'jwk'}),kid:'test'}];
 const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
 const now=Math.floor(Date.now()/1000);
 const mint=override=>{
  const claims={iss:'https://token.actions.githubusercontent.com',aud:new URL('/functions/v1/chess-dna-job',process.env.SUPABASE_URL).href,
   repository:'orenzbit/veyra-chess',repository_id:'1413059363',repository_visibility:'public',
   ref:'refs/heads/main',workflow_ref:'orenzbit/veyra-chess/.github/workflows/background-analysis.yml@refs/heads/main',
   sub:'repo:orenzbit/veyra-chess:ref:refs/heads/main',event_name:'schedule',iat:now,exp:now+300,...override};
  const payload=encode({alg:'RS256',kid:'test'})+'.'+encode(claims);
  return payload+'.'+sign('RSA-SHA256',Buffer.from(payload),privateKey).toString('base64url');
 };
 assert.ok(await verifiedJob(mint({}),keys));
 assert.ok(await verifiedJob(mint({sub:'repo:orenzbit@215128614/veyra-chess@1413059363:ref:refs/heads/main'}),keys));
 assert.equal(await verifiedJob(mint({sub:'repo:other/repo:ref:refs/heads/main'}),keys),false);
 for(const invalid of [{ref:'dev'},{exp:now-1},{aud:'other'},{event_name:'pull_request'},{workflow_ref:'other'},{repository_id:'1'}])
   assert.equal(await verifiedJob(mint(invalid),keys),false);
 assert.equal(await verifiedJob(mint({})+'bad',keys),false);
 assert.equal((await handler({httpMethod:'POST',headers:{}})).statusCode,403);
});
