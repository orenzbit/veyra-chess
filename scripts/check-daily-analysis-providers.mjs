import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {readLinkedArchive} from '../netlify/functions/lib/daily-analysis-archive.mjs';
import {createHandler} from '../netlify/functions/daily-analysis.mjs';

const owner='owner-a';
test('linked Chess.com and Lichess fixtures produce timezone scoped games and safe URLs',async()=>{
  const calls=[];
  const db=async path=>{calls.push(path);assert.match(path,/user_id=eq.owner-a/);return [{data:{usernames:{chesscom:'ChessUser',lichess:'LichessUser'}}}]};
  const fetcher=async url=>{
    const u=new URL(url);calls.push(u.href);
    if(u.hostname==='api.chess.com')return {ok:true,json:async()=>u.pathname.endsWith('/archives')?({archives:['https://api.chess.com/pub/player/ChessUser/games/2026/03']}):({games:[{url:'https://www.chess.com/game/live/12345',end_time:1774611000,pgn:'[White "ChessUser"]\n[Black "Rival"]\n\n1. e4 e5',white:{username:'ChessUser'},black:{username:'Rival'}}]})};
    return {ok:true,text:async()=>JSON.stringify({id:'abcDEF12',createdAt:1774611000000,pgn:'[White "Rival"]\n[Black "LichessUser"]\n\n1. d4 d5'})};
  };
  const result=await readLinkedArchive({owner,day:'2026-03-27',zone:'Asia/Jerusalem',db,fetcher});
  assert.equal(result.complete,true);assert.equal(result.games.length,2);
  assert.deepEqual(result.games.map(g=>g.playerColor),['white','black']);
  assert.ok(result.games.every(g=>g.playedAt.startsWith('2026-03-27')));
  assert.deepEqual(result.games.map(g=>g.sourceUrl),['https://www.chess.com/game/live/12345','https://lichess.org/abcDEF12']);
  assert.equal(calls.filter(x=>x.startsWith('https://')).length,3);
});
test('unlinked accounts cannot close a day; provider failures reject completion',async()=>{
  const db=async()=>[{data:{usernames:{}}}];
  assert.deepEqual(await readLinkedArchive({owner,day:'2026-03-27',zone:'UTC',db,fetcher:assert.fail}),{owner,complete:false,games:[]});
  await assert.rejects(readLinkedArchive({owner,day:'2026-03-27',zone:'UTC',db:async()=>[{data:{usernames:{lichess:'linked'}}}],fetcher:async()=>({ok:false})}));
});
test('account mapping cannot redirect requests to attacker hosts or invalid names',async()=>{
  let count=0;
  const db=async()=>[{data:{usernames:{chesscom:'bad/name',lichess:'good-user'}}}];
  await readLinkedArchive({owner,day:'2026-03-27',zone:'UTC',db,fetcher:async url=>{count++;assert.equal(new URL(url).hostname,'lichess.org');return {ok:true,text:async()=>''}}});
  assert.equal(count,1);
});
test('settings endpoint enforces feature gate, session owner and server derived scope',async()=>{
  let calls=[];
  const event={httpMethod:'POST',headers:{origin:'https://app.test'},rawUrl:'https://app.test/.netlify/functions/daily-analysis',queryStringParameters:{action:'settings'},body:JSON.stringify({enabled:true,timezoneId:'Asia/Jerusalem',atTime:'06:30',ownerId:'someone-else'})};
  const off=createHandler({env:{},currentSession:async()=>({user_id:owner}),userRpc:assert.fail});
  assert.equal(off(event).then? (await off(event)).statusCode:0,503);
  const on=createHandler({env:{DAILY_ANALYSIS_ENABLED:'true'},currentSession:async()=>({user_id:owner,access_token:'user-jwt'}),now:()=>Date.parse('2026-03-27T00:00:00Z'),userRpc:async(user,body)=>{calls.push({user,body});return {enabled:true,timezoneId:'Asia/Jerusalem',atTime:'06:30',firstDay:'2026-03-27',cursorDay:'2026-03-27',latestReport:null}}});
  const response=await on(event);assert.equal(response.statusCode,200);assert.equal(calls[0].body.p_action,'settings');assert.equal(calls[0].body.p_first_day,'2026-03-27');assert.equal(calls[0].body.ownerId,undefined);assert.equal(calls[0].user.user_id,owner);
  assert.equal(JSON.parse(response.body).ownerId,owner);
  const unauth=createHandler({env:{DAILY_ANALYSIS_ENABLED:'true'},currentSession:async()=>null,userRpc:assert.fail});
  assert.equal((await unauth({...event,httpMethod:'GET',queryStringParameters:{action:'state'}})).statusCode,401);
});
test('SQL settings RPC derives owner from auth.uid and isolates reports',async()=>{
  const pg=new PGlite(), a='00000000-0000-4000-8000-000000000011', b='00000000-0000-4000-8000-000000000012';
  try{
    await pg.exec('create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting(\'request.jwt.claim.sub\',true),\'\')::uuid $$;');
    await pg.exec(readFileSync(new URL('../docs/features/daily-analysis-store.sql',import.meta.url),'utf8'));
    await pg.query('insert into auth.users values ($1),($2)',[a,b]);
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[a]);
    const enabled=await pg.query("select public.daily_analysis_user('settings','Asia/Jerusalem','06:30','2026-03-27') as value");
    assert.equal(enabled.rows[0].value.enabled,true);
    const today=await pg.query("select ((now() at time zone 'Asia/Jerusalem')::date)::text as day");
    assert.equal(enabled.rows[0].value.firstDay,today.rows[0].day);
    await pg.query("update daily_private.schedules set cursor_day=cursor_day+1 where owner=$1",[a]);
    const update=await pg.query("select public.daily_analysis_user('settings','Asia/Jerusalem','08:00','2000-01-01') as value");
    assert.notEqual(update.rows[0].value.cursorDay,update.rows[0].value.firstDay);
    assert.equal(update.rows[0].value.firstDay,today.rows[0].day);
    await pg.query("insert into daily_private.results(owner,job,slot,payload) values ($1,$2,'report',$3)",[a,'a'.repeat(64),{report:{day:'2026-03-27',games:[]}}]);
    const report=await pg.query("select public.daily_analysis_user('state') as value");assert.equal(report.rows[0].value.latestReport.day,'2026-03-27');
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[b]);
    const other=await pg.query("select public.daily_analysis_user('state') as value");assert.equal(other.rows[0].value.enabled,false);assert.equal(other.rows[0].value.latestReport,null);
    await pg.query("select set_config('request.jwt.claim.sub',$1,false)",[a]);
    const cancelled=await pg.query("select public.daily_analysis_user('cancel') as value");assert.equal(cancelled.rows[0].value.enabled,false);
  }finally{await pg.close()}
});
test('Jerusalem month boundary reads both UTC buckets even for case-folded archive links',async()=>{
  const base='https://api.chess.com/pub/player/mixed/games/';
  const seen=[];
  const db=async()=>[{data:{usernames:{chesscom:'Mixed'}}}];
  const fetcher=async url=>{
    seen.push(url);
    return {ok:true,json:async()=>url.endsWith('archives')?{archives:[base+'2026/01',base+'2026/02']}:{games:[]}};
  };
  const query={owner,day:'2026-02-01',zone:'Asia/Jerusalem',db,fetcher};
  assert.equal((await readLinkedArchive(query)).complete,true);
  assert.deepEqual(seen.slice(1).map(s=>s.slice(-7)),['2026/01','2026/02']);
  await assert.rejects(readLinkedArchive({...query,fetcher:async url=>url.endsWith('archives')?fetcher(url):{ok:true,json:async()=>({games:[{}]})}}));
});
