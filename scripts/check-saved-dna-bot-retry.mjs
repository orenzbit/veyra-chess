import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { retryPersonalBotBuildFromSavedReport, createEmptyEvolutionState } from '../dist/src/evolution-store.js';
const { Chess } = createRequire(import.meta.url)('../public/vendor/veyra-rules/chess-compat.js');
const userId='saved-report-retry-user';
const pgns=[
  '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 Nf6 1-0',
  '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Nf3 Be7 1-0',
  '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 1-0',
];
const games=pgns.map((pgn,i)=>({
  id:'retry-'+i,fingerprint:'retry-game-'+i,pgn,playerColor:i===1?'black':'white',date:`2026-10-0${i+1}`,
  source:'chesscom',timeClass:'rapid',analysis:{moves:[],summary:{whiteAcc:80,blackAcc:81}},
}));
const report={schemaVersion:2,timeControls:{bullet:{games:[]},blitz:{games:[]},rapid:{games:games.map(g=>({fingerprint:g.fingerprint,playerColor:g.playerColor,date:g.date,result:'win'}))}}};
let serverState=null,partialArchiveFailure=true,saves=0,archives=0,confirmed=null;
const learningArchive=new Map(),dnaGames=new Map(games.map(g=>[g.fingerprint,{...g}]));
const originalFetch=globalThis.fetch;
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});
globalThis.fetch=async(url,options={})=>{
  const parsed=new URL(String(url),'https://veyra.example');
  if(parsed.pathname==='/api/evolution-state'&&parsed.searchParams.get('action')==='mine'){
    const hydrated=serverState?{...serverState,learnedGames:serverState.learningGameRefs.map(ref=>learningArchive.get(ref))}:null;
    return response({ok:true,userId,isOwner:false,state:hydrated,revision:serverState?.revision||0});
  }
  if(parsed.pathname==='/api/chess-dna'&&parsed.searchParams.get('action')==='latest')
    return response({ok:true,report:{report_id:'saved-report-id',report_json:report}});
  if(parsed.pathname==='/api/evolution-state'&&parsed.searchParams.get('action')==='learning-games'){
    const refs=parsed.searchParams.get('fingerprints').split(',');
    return response({ok:true,userId,games:refs.map(ref=>learningArchive.get(ref)||null)});
  }
  if(parsed.pathname==='/api/chess-dna'&&parsed.searchParams.get('action')==='games'){
    const refs=parsed.searchParams.get('fingerprints').split(',');
    return response({ok:true,games:refs.map(fingerprint=>({fingerprint,game_json:dnaGames.get(fingerprint)}))});
  }
  const body=JSON.parse(options.body||'{}');
  if(body.action==='append-learning-games'){
    archives++;
    if(partialArchiveFailure){learningArchive.set(body.games[0].fingerprint,structuredClone(body.games[0]));partialArchiveFailure=false;return response({ok:false,error:'temporary_write_failure'},503);}
    for(const game of body.games)if(!learningArchive.has(game.fingerprint))learningArchive.set(game.fingerprint,structuredClone(game));
    return response({ok:true,count:body.games.length});
  }
  if(body.action==='save-mine'){
    assert.equal(body.expectedRevision,serverState?.revision||0);
    for(const ref of body.state.learningGameRefs)assert.ok(learningArchive.has(ref),'state may not reference an unpersisted archive game');
    serverState=structuredClone(body.state);saves++;
    return response({ok:true,revision:serverState.revision});
  }
  throw Error('Unexpected request '+url);
};
try{
  let lastStatus='unknown';
  const params={userId,isCurrentOwner:()=>true,getCurrentEvolution:()=>serverState||createEmptyEvolutionState(userId),isOwnerAccount:false,ChessCtor:Chess,
    onStateUpdated:state=>{confirmed=state;},onBotStatus:status=>{lastStatus=status;},onPublicOrenUpdated:()=>assert.fail('private account must not publish public Oren bot')};
  const failed=await retryPersonalBotBuildFromSavedReport(params);
  assert.match(failed,/נכשל|לא אושרה/);
  assert.equal(lastStatus,'bot_failed');
  assert.equal(saves,0,'partial archive writes must not claim a bot is ready');
  assert.equal(learningArchive.size,1,'failure fixture must leave one confirmed archive row');
  const retried=await retryPersonalBotBuildFromSavedReport(params);
  assert.match(retried,/ · /);
  assert.equal(lastStatus,'bot_ready');
  assert.ok(confirmed?.personalBot?.active,'retry should build the first active bot from saved DNA evidence');
  assert.equal(confirmed.personalBot.active.version,'v1');
  assert.equal(saves,1);
  assert.equal(archives,2);
  assert.equal(learningArchive.size,games.length);
  assert.equal(serverState.learnedGames.length,0,'saved model state must keep PGNs out of its bounded wire document');
  for(const game of games)assert.equal(learningArchive.get(game.fingerprint).pgn,game.pgn,'exact source PGN must survive archive retry');
  assert.equal(serverState.learningGameRefs.length,games.length);
  const afterReload=await retryPersonalBotBuildFromSavedReport(params);
  assert.match(afterReload,/אין משחקים חדשים|נשמר ללא שינוי|גרסת הבוט הפעילה/);
  assert.equal(serverState.personalBot.active.version,'v1');
  console.log('PASS: partial archive failure recovered from saved DNA PGNs; bot confirmed only after reference-complete state save; retry did not rerun DNA.');
}finally{globalThis.fetch=originalFetch;}
