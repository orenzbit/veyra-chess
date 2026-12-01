// Local PostgreSQL via a test-only PGlite installation. Supabase Auth and its HTTP transport are simulated.
import gate from '../netlify/edge-functions/gate.ts';
import scheduled, {config as schedule} from '../netlify/functions/private-monthly-hourly.mjs';
import {handler as sourceBackground} from '../netlify/functions/private-monthly-build-background.mjs';
import {runHostedMonth,seedHostedMonth} from '../netlify/functions/lib/private-monthly-job.mjs';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, mkdtempSync, rmSync, copyFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { openPrivateStore } from './private-monthly/store.mjs';
import { syncMonthlyRuns, syncMonthlyProgress } from './private-monthly/site-sync.mjs';
import { handler as sourceReader } from '../netlify/functions/private-monthly.mjs';
import { handler as account } from '../netlify/functions/auth.mjs';
import { makeHumanToken } from '../netlify/functions/_lib.mjs';

const bundle=process.env.MONTHLY_FUNCTION_BUNDLE;
const loadFn=(path)=>import(pathToFileURL(join(bundle,path)).href);
const background=bundle?(await loadFn('private-monthly-build-background/private-monthly-build-background.js')).handler:sourceBackground;
const readMonthly=bundle?(await loadFn('private-monthly/private-monthly.js')).handler:sourceReader;
const hourly=bundle?(await loadFn('private-monthly-hourly/netlify/functions/private-monthly-hourly.mjs')).default:scheduled;
globalThis.Deno={env:{get:(key)=>process.env[key]}};
const { PGlite } = await import(process.env.PGLITE_MODULE
  ? pathToFileURL(resolve(process.env.PGLITE_MODULE)).href : '@electric-sql/pglite');
const pg = new PGlite();
const owner = randomUUID(), other = randomUUID();
Object.assign(process.env, {
  SUPABASE_URL: 'http://private-monthly.invalid', SUPABASE_SECRET_KEY: randomUUID(),
  SUPABASE_ANON_KEY: randomUUID(), AUTH_SESSION_SECRET: randomUUID(),
  BOT_CHALLENGE_SECRET: randomUUID(), OREN_MONTHLY_OWNER_ID: owner,
});
const dir = mkdtempSync(join(tmpdir(),'private-monthly-site-'));
const file = join(dir,'private.sqlite');
if (process.env.MONTHLY_TEST_ARCHIVE) copyFileSync(process.env.MONTHLY_TEST_ARCHIVE,file);
const db = openPrivateStore(file);
const tokenSessions = new Map();
const human = '__Host-human=' + makeHumanToken().token;
let loseReply = false;
let chessDown=false;
let signedStarts=0;
const calls = {
  private_month_index: ['p_owner'], read_private_month: ['p_owner','p_month'],
  publish_private_month: ['p_owner','p_month','p_status','p_detail','p_model','p_digest'],
  claim_private_month_job:['p_owner','p_lease'],save_private_month_job:['p_owner','p_lease','p_checkpoint','p_sha'],
  finish_private_month_job:['p_owner','p_lease','p_error'],
  set_private_month_progress: ['p_owner','p_at','p_sample'],
};
async function rpc(name, body) {
  const keys = calls[name];
  assert(keys);
  const args = keys.map(key => body[key]);
  const query = 'select public.'+name+'('+keys.map((_,i)=>'$'+(i+1)).join(',')+') as value';
  return (await pg.query(query,args)).rows[0].value;
}
globalThis.fetch = async (url, init) => {
  const target = new URL(url);
  if(target.hostname==='api.chess.com'){
    if(chessDown) return new Response(null,{status:503});
    return Response.json({archives:[]});
  }
  if(target.hostname==='runner.invalid'){
    assert.equal(target.pathname,'/.netlify/functions/private-monthly-build-background');
    signedStarts++;
    return gate(new Request(url,init),{next:async()=>{
      const response=await background({httpMethod:init.method,headers:init.headers});
      return new Response(null,{status:response.statusCode});
    }});
  }
  assert.equal(target.origin,process.env.SUPABASE_URL);
  const input = JSON.parse(init.body || '{}');
  if (target.pathname === '/auth/v1/token') {
    const uid = input.email === 'oren@example.test' ? owner : other;
    const id = randomUUID();
    const token='e30.'+Buffer.from(JSON.stringify({session_id:id})).toString('base64url')+'.local';
    tokenSessions.set(id,uid);
    return Response.json({user:{id:uid,email:input.email,user_metadata:{}},access_token:token,refresh_token:randomUUID()});
  }
  const name=target.pathname.split('/').at(-1);
  assert.equal(new Headers(init.headers).get('apikey'),process.env.SUPABASE_SECRET_KEY);
  if(name==='auth_session_active') return Response.json(tokenSessions.has(input.p_session_id));
  const value = await rpc(name,input);
  if(loseReply && name==='publish_private_month') {loseReply=false;throw Error('simulated lost reply after commit');}
  return Response.json(value || null);
};
async function signIn(email) {
  const response=await account({httpMethod:'POST',rawUrl:'https://example.test/api/auth',headers:{
    origin:'https://example.test',host:'example.test',cookie:human,'x-nf-client-connection-ip':'127.0.0.1',
  },body:JSON.stringify({action:'login',email,password:randomUUID()})});
  assert.equal(response.statusCode,200);
  return response.headers['set-cookie'].split(';')[0];
}
const index = (cookie,month) => readMonthly({httpMethod:'GET',headers:{cookie},queryStringParameters:month?{month}:{}});
try {
  await pg.exec('create schema auth; create table auth.users(id uuid primary key); create role anon; create role authenticated; create role service_role bypassrls;');
  await pg.query('insert into auth.users values($1),($2)',[owner,other]);
  await pg.exec(readFileSync('supabase/migrations/20261201183028_private_monthly_bot.sql','utf8'));
  for (const role of ['anon','authenticated']) {
    await pg.exec('set role '+role);
    await assert.rejects(pg.query('select * from public.private_monthly_runs'),/permission denied/);
    await assert.rejects(pg.query('select public.private_month_index($1)',[owner]),/permission denied/);
    await pg.exec('reset role');
  }
  await pg.exec('set role service_role');
  if (!process.env.MONTHLY_TEST_ARCHIVE) {
    const model=JSON.stringify({version:'2026-10',isAdaptivePersonalBot:true,positionBook:{}});
    db.prepare('insert into versions values(?,?,?,?)').run('2026-10',model,createHash('sha256').update(model).digest('hex'),'[]');
    db.prepare('insert into runs values(?,?,?)').run('2026-10','approved',JSON.stringify({special:{gain:100},example:{san:'e4'}}));
    db.prepare('insert into runs values(?,?,?)').run('2026-11','insufficient','{"newGames":0}');
  }
  const ownerCookie = await signIn('oren@example.test'), otherCookie=await signIn('other@example.test');
  assert.equal((await index(otherCookie)).statusCode,404);
  assert.equal((await index('','active')).statusCode,404);
  loseReply=true;
  await assert.rejects(syncMonthlyRuns(db),/lost reply/);
  await syncMonthlyRuns(db);
  assert.deepEqual(await syncMonthlyRuns(db),[]);
  const info=JSON.parse((await index(ownerCookie)).body);
  assert.deepEqual(info.versions,['2026-10']); assert.equal(info.specials[0].month,'2026-10');
  assert.equal(info.latest.status,'insufficient'); assert.equal(info.example.month,'2026-10');
  const current=await index(ownerCookie,'active'), frozen=await index(ownerCookie,'2026-10');
  assert.equal(current.body,frozen.body);assert.equal(current.headers['content-encoding'],'gzip');
  const decoded=gunzipSync(Buffer.from(current.body,'base64'));
  assert.equal(createHash('sha256').update(decoded).digest('hex'),db.prepare('select digest from versions where month=?').get('2026-10').digest);
  assert.equal((await index(ownerCookie,'2026-11')).statusCode,404);
  assert.equal((await index(ownerCookie,'invalid')).statusCode,400);
  assert.equal((await index(otherCookie,'2026-10')).statusCode,404);
  const failure={p_owner:owner,p_month:'2026-12',p_status:'failed',p_detail:{message:'בניית הבוט נכשלה'},p_model:null,p_digest:null};
  await rpc('publish_private_month',failure);
  assert.equal(JSON.parse((await index(ownerCookie)).body).latest.status,'failed');
  assert.equal((await index(ownerCookie,'active')).body,current.body);
  await syncMonthlyProgress(owner,{month:'2026-12',san:'e4'});
  assert.equal(JSON.parse((await index(ownerCookie)).body).live.san,'e4');
  await rpc('publish_private_month',{...failure,p_status:'insufficient'});
  await rpc('publish_private_month',failure);
  assert.equal(JSON.parse((await index(ownerCookie)).body).latest.status,'insufficient');
  assert.equal(JSON.parse((await index(ownerCookie)).body).live,null);
  assert.deepEqual((await rpc('private_month_index',{p_owner:other})).versions,[]);
  const workerOwner=randomUUID();
  await pg.exec('reset role');
  await pg.query('insert into auth.users values($1)',[workerOwner]);
  await pg.exec('set role service_role');
  process.env.OREN_MONTHLY_OWNER_ID=workerOwner;
  await seedHostedMonth(db);
  await seedHostedMonth(db);
  const workerIndex=()=>rpc('private_month_index',{p_owner:workerOwner});
  assert.deepEqual((await workerIndex()).versions,['2026-10']);
  const saved=await rpc('read_private_month',{p_owner:workerOwner,p_month:'active'});
  assert.equal(saved.gzip,current.body);
  const held=randomUUID();
  await rpc('claim_private_month_job',{p_owner:workerOwner,p_lease:held});
  assert.deepEqual(await runHostedMonth(),{busy:true});
  await rpc('finish_private_month_job',{p_owner:workerOwner,p_lease:held,p_error:null});
  const after=await runHostedMonth({now:'2027-01-01T07:00:00Z'});
  assert.deepEqual(after.months,[{month:'2026-12',status:'insufficient'}]);
  assert.deepEqual((await runHostedMonth({now:'2027-01-01T08:00:00Z'})).months,[]);
  chessDown=true;
  await assert.rejects(runHostedMonth({now:'2027-01-01T09:00:00Z'}));
  assert((await workerIndex()).collectionError);
  assert.equal((await rpc('read_private_month',{p_owner:workerOwner,p_month:'active'})).gzip,current.body);
  chessDown=false;
  process.env.URL='https://runner.invalid';
  process.env.OREN_MONTHLY_JOB_SECRET=randomUUID();
  assert.equal(schedule.schedule,'5 * * * *');
  assert.equal((await background({httpMethod:'POST',headers:{}})).statusCode,404);
  assert.equal((await gate(new Request('https://runner.invalid/.netlify/functions/private-monthly-build-background',{method:'POST'}),{next:()=>assert.fail()})).status,404);
  assert.equal((await hourly()).status,204);
  assert.equal(signedStarts,1);assert.equal((await workerIndex()).collectionError,null);
  console.log('PASS signed hourly invocation, background worker, durable checkpoint restored twice, private seed, concurrent claim, provider failure and recovery');
  process.env.OREN_MONTHLY_OWNER_ID=owner;
  // A new worker with a complete synthetic December archive must actually invoke the quality gate.
  const newOwner=randomUUID();
  await pg.exec('reset role');await pg.query('insert into auth.users values($1)',[newOwner]);await pg.exec('set role service_role');
  process.env.OREN_MONTHLY_OWNER_ID=newOwner;
  const december='https://api.chess.com/pub/player/orenzbit/games/2026/12';
  const games=Array.from({length:36},(_,i)=>{
    const pgn='[Event "Local game"]\n[Link "https://www.chess.com/game/live/'+(1234000000+i)+'"]\n[White "orenzbit"]\n[Black "local"]\n[UTCDate "2026.12.15"]\n[UTCTime "12:00:00"]\n\n1. e4 e5 2. Nf3 Nc6 *';
    return {rules:'chess',pgn,end_time:1797336000};
  });
  const feed=async url=>Response.json(url.endsWith('/archives')?{archives:[december]}:{games});
  const built=await runHostedMonth({now:'2027-01-01T07:00:00Z',fetchImpl:feed});
  assert.deepEqual(built.months,[{month:'2026-12',status:'rejected'}]);
  const fresh=await rpc('private_month_index',{p_owner:newOwner});
  assert(fresh.latest.detail.training>=20);assert.equal(fresh.latest.detail.report.approved,false);
  assert.equal(fresh.versions.length,0);
  process.env.OREN_MONTHLY_OWNER_ID=owner;
  console.log('PASS fresh hosted worker downloads simulated games, builds a candidate and withholds it on insufficient validation');
  tokenSessions.clear();
  assert.equal((await index(ownerCookie,'active')).statusCode,404);
  console.log('PASS SQL migration, role permissions, account login, private index, active/archive bytes, lost-reply retry, failed month, progress, stale attempt, account isolation and revoked session');
  console.log('model bytes',decoded.length,'compressed bytes',Buffer.from(current.body,'base64').length);
} finally { db.close();await pg.close();rmSync(dir,{recursive:true,force:true}); }
