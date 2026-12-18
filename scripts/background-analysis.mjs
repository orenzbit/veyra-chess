import {dailyBatch, yesterdayLocalDate, selectYesterdayGames, classifyDailyCandidates, uniqueDailyGames} from '../dist/src/daily-review.js';
import {readFile} from 'node:fs/promises';
import {ChessThread} from './chess-pool.mjs';
import {Chess} from '../public/vendor/veyra-rules/chess-compat.js';
import {handler, hashPgn} from '../netlify/functions/chess-dna.mjs';
import {DNA_ENGINE_VERSION, DNA_ANALYSIS_SCHEMA_VERSION, selectLatestDnaGames} from '../dist/src/chess-dna.js';
import {buildSavedDnaReport, extractClockTags, dnaClockSeconds} from '../dist/src/dna-shared.js';
import {analyzeGameMoves, computeReviewSummary, ReviewAnalysisError} from '../dist/src/review-metrics.js';
import {executeFastDnaScan, batchItems, DEFAULT_DNA_CUSTOM_COUNTS, computeEarlyStopFetchLimit} from '../dist/src/dna-fast-scan.js';
import {courseGameSplit, stableCourseGameId} from '../dist/src/course-game-identity.js';
import {fetchArchiveGames} from '../dist/src/game-archive.js';

globalThis.Worker = ChessThread;
export function makeBoardState(pgn) {
  const c = new Chess();
  c.loadPgn(pgn);
  return {hist:c.history({verbose:true})};
}
export async function openings() {
  const rows = JSON.parse(await readFile('public/data/openings.json','utf8'));
  return new Set(rows.map(x=>String(x.m||'').trim()).filter(Boolean));
}

// Remote storage resolves the account on the server. Local tests inject a database.
export async function run({now=Date.now(), owner, provider, username, remote, archive=fetchArchiveGames, db}) {
  if ((!remote && !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(owner||'')) ||
      !['lichess','chesscom'].includes(provider) || !/^[\w-]{1,64}$/.test(username||'')) throw Error('Invalid runner configuration');
  const origin='https://scheduled.invalid';
  async function request(query, body) {
    if(remote)return remote(query,body);
    const res=await handler({rawUrl:origin, headers:{origin}, httpMethod:body?'POST':'GET',
      queryStringParameters:query,body:JSON.stringify(body)}, {
      currentSession:async()=>({user_id:owner}), supabaseRequest:db
    });
    const data=JSON.parse(res.body);
    return {ok:res.statusCode===200 && data.ok,status:res.statusCode,data};
  }
  async function checked(query,body) {
    const res=await request(query,body);
    if(!res.ok) throw Error(res.data.error || 'Storage failed');
    return res.data;
  }
  const counts=DEFAULT_DNA_CUSTOM_COUNTS;
  const fetched=await archive(provider,username,computeEarlyStopFetchLimit(counts),{...counts,bufferPerClass:6});
  if(fetched.incomplete) throw Error('Incomplete archive');
  const eligible=new Map();
  for(const game of fetched.games) {
    if(game.source===provider && courseGameSplit(game)==='train') eligible.set(stableCourseGameId(game),game);
  }
  const selection=selectLatestDnaGames([...eligible.values()],counts);
  const chosen=['bullet','blitz','rapid'].flatMap(k=>selection.selected[k]);
  // Prepare yesterday's eligible reviews beyond the report quotas without
  // changing the statistical sample or publishing partial reports.
  const yesterday=yesterdayLocalDate(new Date(now));
  const daily=dailyBatch(classifyDailyCandidates(uniqueDailyGames(
    selectYesterdayGames(fetched.games,yesterday))).eligible)
    .filter(g=>g.source===provider && ['bullet','blitz','rapid'].includes(g.timeClass));
  const unique=new Map();
  for(const g of [...chosen,...daily]) {
    const fingerprint=hashPgn(g.pgn);
    if(!unique.has(fingerprint)) unique.set(fingerprint,{...g,fingerprint});
  }
  const identified=[...unique.values()];
  if(!chosen.length && !identified.length) throw Error('No eligible games');
  const cached=new Map();
  for(const batch of batchItems(identified,40)) {
    const {games}=await checked({action:'games',fingerprints:batch.map(g=>g.fingerprint).join(','),
      engineVersion:DNA_ENGINE_VERSION,analysisVersion:DNA_ANALYSIS_SCHEMA_VERSION});
    for(const row of games) cached.set(row.fingerprint,row.game_json);
  }
  const noop=()=>{};
  const result=await executeFastDnaScan({
    identified,cached,openingSet:await openings(),Chess,makeBoardState,
    parseGameClocks(pgn,moves) {
      const times=extractClockTags(pgn).map(dnaClockSeconds);
      return times.length===moves.length && !times.includes(null)?times:[];
    },
    buildSaveGamePayload:({fingerprint,pgn,date,timeClass,playerColor,source},analysis)=>({
      action:'save-game',fingerprint,pgn,game:{date,timeClass,playerColor,source,analysis}}),
    analyzeGameMoves,computeReviewSummary,ReviewAnalysisError,
    dnaRequest:(_,opts)=>request({},opts.body),assertSameOwner:noop,setStatus:noop,
    setProgress:({done,total})=>console.log('Games',done,total),onPoolCreated:noop
  });
  result.archiveSnapshot=fetched;
  if(!chosen.length) return result;
  const report=buildSavedDnaReport(result.analyzed.slice(0,chosen.length),selection,cached,{provider,username,warning:fetched.warning||''});
  const latest=(await checked({action:'latest'})).report?.report_json;
  const content=({generatedAt,savedAt,execution,...rest})=>JSON.stringify(rest,
    (_,v)=>v && typeof v==='object' && !Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
  if(!latest || content(latest)!==content(report)) {
    await checked({}, {action:'save-report',reportId:crypto.randomUUID(),report});
  }
  return result;
}
const endpoint='https://veyra-chess.netlify.app/api/chess-dna-job';
let token='', refresh=0;
async function remote(query,body){
  if(Date.now()>=refresh){
    const url=new URL(process.env.ACTIONS_ID_TOKEN_REQUEST_URL);
    url.searchParams.set('audience',endpoint);
    const res=await fetch(url,{headers:{authorization:'Bearer '+process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN},redirect:'error'});
    if(!res.ok)throw Error('Actions identity unavailable');
    token=(await res.json()).value;
    refresh=Date.now()+180000;
  }
  const response=await fetch(new URL("/.netlify/functions/chess-dna-job",endpoint),{method:'POST',redirect:'error',signal:AbortSignal.timeout(30000),
    headers:{'x-veyra-job':token,'content-type':'application/json'},body:JSON.stringify({query,body})});
  const data=await response.json().catch(()=>({}));
  return {ok:response.ok&&data.ok,status:response.status,data};
}
if(import.meta.main) {
  // A merge can trigger this job before Netlify finishes deploying the new endpoint.
  for(let i=0;i<10;i++){
    const ready=await remote({action:'latest'});
    if(ready.ok)break;
    const reason=['job_identity_invalid','scheduled_storage_unavailable','HUMAN_CHECK_REQUIRED','UNAUTHENTICATED'].includes(ready.data.error)?ready.data.error:'gateway';
    console.log('Waiting for production',ready.status,reason);
    if(i===9)throw Error('Production endpoint unavailable: '+ready.status);
    await new Promise(resolve=>setTimeout(resolve,15000));
  }
  const config={provider:'chesscom',username:'orenzbit',remote};
  const result=await run(config);
  console.log({analyzed:result.analyzedCount,reused:result.reusedCount});
  const second=await run({...config,archive:async()=>result.archiveSnapshot});
  if(second.analyzedCount!==0 || second.reusedCount!==result.completedGames)throw Error('Cache verification failed');
  console.log('Verified persisted games',second.reusedCount);
}
