import {test,before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {authorized,runDaily} from '../netlify/functions/lib/daily-analysis-runner.mjs';
import {dispatchDaily} from '../netlify/functions/daily-analysis-scheduled.mjs';

const env={DAILY_ANALYSIS_ENABLED:'true',DAILY_ANALYSIS_JOB_SECRET:'x'.repeat(32),URL:'https://example.invalid'};
const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
const start=Date.parse('2026-03-28T03:00:00Z');
const pg=new PGlite();
const sql=async (q,params=[]) => (await pg.query(q,params)).rows;
const db=async(op,args={})=>(await sql('select public.daily_analysis_store($1,$2) as result',[op,args]))[0].result;
const game={playerColor:'white',pgn:'1. e4 e5',source:'lichess',id:'a',playedAt:'2026-03-27T11:00:00Z'};
const games=[game,{...game,pgn:'1. d4 d5',id:'b'}];
const snapshot=async ({owner})=>({owner,complete:true,games});
const run=(args={})=>runDaily({env,clock:()=>start,db,readArchive:snapshot,analyze:()=>[],...args});
const again=()=>sql("update daily_private.schedules set poll_after='-infinity'");
const state=async()=> (await sql('select cursor_day::text as cursor,lease from daily_private.schedules where owner=$1',[a]))[0];
before(async()=>{
  await pg.exec('create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);');
  await pg.exec(readFileSync(new URL('../docs/features/daily-analysis-store.sql',import.meta.url),'utf8'));
  await sql('insert into auth.users values ($1),($2)',[a,b]);
});
after(()=>pg.close());
beforeEach(async()=>{
  await sql('delete from daily_private.schedules');
  await sql("insert into daily_private.schedules(owner,zone,at_time,first_day,cursor_day,enabled) values ($1,'Asia/Jerusalem','06:00','2026-03-27','2026-03-27',true),($2,'Asia/Jerusalem','06:00','2026-03-27','2026-03-27',false)",[a,b]);
});
test('disabled by default and independent per-account consent',async()=>{
  for(const off of [{},{...env,DAILY_ANALYSIS_ENABLED:'false'},{...env,DAILY_ANALYSIS_JOB_SECRET:'short'}]){
    assert.equal((await dispatchDaily(off,assert.fail,start)).status,204);
    assert.deepEqual(await run({env:off,db:assert.fail}),{disabled:true});
  }
  assert.deepEqual((await db('poll')).map(p=>p.owner),[a]);
  assert.deepEqual(await db('poll'),[]);
});
test('dispatch to signed worker with timestamp and POST only',async()=>{
  await dispatchDaily(env,async(url,init)=>{
    assert.equal(url.href,env.URL+'/.netlify/functions/daily-analysis-background');
    assert.equal(init.redirect,'error');
    const e={httpMethod:init.method,headers:init.headers};
    assert.ok(authorized(e,env,start));
    assert.ok(!authorized(e,env,start+120001));
    assert.ok(!authorized({...e,httpMethod:'GET'},env,start));
    assert.ok(!authorized(e,{...env,DAILY_ANALYSIS_JOB_SECRET:'y'.repeat(32)},start));
    return {ok:true};
  },start);
  await assert.rejects(dispatchDaily(env,async()=>({ok:false}),start));
});
test('local cutoff, no pre-consent dates, replay throttle and next day',async()=>{
  assert.equal((await run({clock:()=>start-1})).skipped,1);
  await again();
  assert.equal((await run()).published,1);
  assert.deepEqual(await state(),{cursor:'2026-03-28',lease:null});
  await again();
  assert.equal((await run()).skipped,1);
  await again();
  assert.equal((await run({clock:()=>start+86400000})).published,1);
  assert.equal((await state()).cursor,'2026-03-29');
});
test('failure after one game persists checkpoint across workers, late game upserts report',async()=>{
  const seen=[];
  const fail=await run({analyze:g=>{seen.push(g.id);if(g.id==='b')throw Error('interrupt');return [1];}});
  assert.equal(fail.failed,1);
  assert.deepEqual(await state(),{cursor:'2026-03-27',lease:null});
  assert.equal((await sql('select slot from daily_private.results')).length,1);
  await again();
  assert.equal((await run({analyze:g=>{seen.push(g.id);return [2];}})).published,1);
  assert.deepEqual(seen,['a','b','b']);
  await sql("update daily_private.schedules set replay_after=null,poll_after='-infinity'");
  const late=await run({readArchive:async({owner})=>({owner,complete:true,games:[...games,{...game,id:'c',pgn:'1. c4'}]}),
    analyze:g=>{seen.push(g.id);return [3];}});
  assert.equal(late.published,1);
  assert.deepEqual(seen,['a','b','b','c']);
  const reports=await sql("select payload from daily_private.results where slot='report'");
  assert.equal(reports.length,1);
  assert.equal(reports[0].payload.report.games.length,3);
  assert.equal((await state()).cursor,'2026-03-28');
  assert.ok(!JSON.stringify(reports).includes(game.pgn));
});
test('fencing, foreign account, lease expiry and opt-out during worker',async()=>{
  const [plan]=await db('poll');
  const args={...plan,day:plan.cursor,job:'a'.repeat(64),key:'b'.repeat(64),value:[1]};
  const lease=await db('claim',args);
  assert.ok(lease);
  assert.equal(await db('claim',args),null);
  assert.equal(await db('save',{...args,lease,owner:b}),null);
  await assert.rejects(db('save',{...args,lease,job:'c'.repeat(64)}));
  await sql("update daily_private.schedules set expires=now()-interval '1 second'");
  const next=await db('claim',args);
  assert.notEqual(next,lease);
  await assert.rejects(db('save',{...args,lease}));
  await sql('update daily_private.schedules set enabled=false');
  assert.equal(await db('save',{...args,lease:next}),null);
  assert.deepEqual(await sql('select * from daily_private.results'),[]);
});
test('incomplete source cannot advance cursor or prevent another owner finishing',async()=>{
  await sql('update daily_private.schedules set enabled=true');
  const result=await run({readArchive:async({owner})=>({owner,complete:owner===b,games:[]})});
  assert.equal(result.failed,1);assert.equal(result.published,1);
  assert.equal((await state()).cursor,'2026-03-27');
  assert.deepEqual(await sql('select owner from daily_private.results'),[{owner:b}]);
});
test('earliest incomplete day first, isolated job budget',async()=>{
  const days=[];
  const clock=()=>start+86400000*10;
  const readArchive=async({owner,day})=>{days.push(day);return {owner,complete:true,games:[]};};
  await run({clock,readArchive});
  await again();
  await run({clock,readArchive});
  assert.deepEqual(days,['2026-03-27','2026-03-28']);
  await again();
  let calls=0;
  assert.equal((await run({clock:()=>calls++?start+1000000:start})).deferred,1);
});
test('unprivileged roles cannot read private data or call store RPC',async()=>{
  for(const role of ['anon','authenticated']){
    await sql('set role '+role);
    try{
      await assert.rejects(db('poll'),/permission denied/);
      await assert.rejects(sql('select * from daily_private.results'),/permission denied/);
    }finally{await sql('reset role');}
  }
  await sql('set role service_role');
  try {assert.equal((await db('poll')).length,1);} finally{await sql('reset role');}
});
test('integrated worker stores Chessy results without the PGN',async()=>{
  const done=await run({analyze:undefined,readArchive:async({owner})=>({owner,complete:true,games:[game]})});
  assert.equal(done.published,1);
  const stored=await sql("select payload from daily_private.results where slot='report'");
  assert.equal(stored[0].payload.report.games[0][1][0].played,'e2e4');
  assert.ok(!JSON.stringify(stored).includes(game.pgn));
});
test('DST skipped local time runs on next tick and repeated hour never republishes',async()=>{
  for(const [day,ticks] of [
    ['2026-03-07',['2026-03-08T06:55:00Z','2026-03-08T07:00:00Z']],
    ['2026-10-31',['2026-11-01T05:25:00Z','2026-11-01T05:30:00Z','2026-11-01T06:30:00Z']]
  ]){
    await sql("update daily_private.schedules set zone='America/New_York', first_day=$1,cursor_day=$1,at_time=$2 where owner=$3",[day,ticks.length===2?'02:30':'01:30',a]);
    for(const [i,stamp] of ticks.entries()){
      await again();
      const result=await run({clock:()=>Date.parse(stamp)});
      assert.equal(result.published,Number(i===1));
    }
  }
});
