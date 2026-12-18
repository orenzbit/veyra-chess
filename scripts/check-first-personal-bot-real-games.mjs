// First bot acceptance: public repository PGNs, real chess rules and actual post-DNA client flow.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {Chess}=require('../public/vendor/veyra-rules/chess-compat.js');
const evo=await import('../dist/src/evolution-store.js');
const bot=await import('../dist/src/past-you-bot.js');
const identity=await import('../dist/src/course-game-identity.js');
const {timeClassOf}=await import('../netlify/functions/lib/puzzle-sources.mjs');
const {readdir}=await import('node:fs/promises');
const root=new URL('../',import.meta.url);
const names=(await readdir(root)).filter(n=>/^orenzbit-\d{4}-\d{2}(?: \(\d+\))?\.pgn$/.test(n)).sort().reverse();
const raw=(await Promise.all(names.map(n=>readFile(new URL(n,root),'utf8')))).join('\n');
const games=[],ids=new Set();
for(const pgn of raw.split(/(?=^\[Event\s)/m)){
  const h=Object.fromEntries([...pgn.matchAll(/^\[(\w+) "([^"]*)"\]/gm)].map(m=>[m[1],m[2]]));
  const white=h.White?.toLowerCase()==='orenzbit',black=h.Black?.toLowerCase()==='orenzbit';
  if(white===black||h.FEN)continue;
  const timeClass=timeClassOf(h);
  if(!['rapid','blitz','bullet'].includes(timeClass))continue;
  const game={pgn,playerColor:white?'white':'black',date:(h.UTCDate||h.Date||'').replaceAll('.','-'),source:'chesscom',timeClass};
  const id=identity.stableCourseGameId(game);
  if(ids.has(id)||identity.isProtectedCourseGame(game))continue;
  const board=new Chess();
  try{board.loadPgn(pgn);}catch{continue;}
  if(board.history().length<12)continue;
  // Synthetic classification fixture derived from the actual legal move sequence;
  // exercises DNA-sized storage and course evidence, NOT measured engine strength.
  const moves=board.history({verbose:true}).map((m,index)=>({index,playedUci:m.lan||m.from+m.to+(m.promotion||''),bestUci:m.lan||m.from+m.to+(m.promotion||''),classification:'good',whiteChanceBefore:50,whiteChanceAfter:50}));
  ids.add(id);games.push({...game,id,fingerprint:id,analysis:{moves,summary:{}}});
  if(games.length===500)break;
}
assert.equal(games.length,500,'must use 500 genuine recorded games, not synthetic PGNs');
const userId='first-bot-real-games';
let state=evo.createEmptyEvolutionState(userId),accepted=null,saves=0,failArchive=false;
const archive=new Map();
const {hydrateLearningState,readLearningPage}=await import('../netlify/functions/lib/evolution-learning-archive.mjs');
const db=async query=>{
  const q=new URLSearchParams(query.split('?')[1]),f=q.get('fingerprint');
  let rows=[...archive.values()].sort((a,b)=>a.fingerprint<b.fingerprint?-1:a.fingerprint>b.fingerprint?1:0);
  if(f?.startsWith('in.'))rows=rows.filter(g=>f.includes('"'+g.fingerprint+'"'));
  if(f?.startsWith('gt.'))rows=rows.filter(g=>g.fingerprint>f.slice(3));
  return rows.slice(0,Number(q.get('limit')||20)).map(g=>({fingerprint:g.fingerprint,game_json:g}));
};
const originalFetch=globalThis.fetch;
globalThis.fetch=async (url,options={})=>{
  if(String(url).includes('action=mine'))return Response.json({ok:true,userId,isOwner:false,state:await hydrateLearningState(userId,state,db),revision:state.revision});
  const body=JSON.parse(options.body);
  if(body.action==='append-learning-games'){
    if(failArchive)return Response.json({ok:false},{status:503});
    for(const game of body.games)if(!archive.has(game.fingerprint))archive.set(game.fingerprint,structuredClone(game));
    return Response.json({ok:true,count:body.games.length});
  }
  assert.equal(body.action,'save-mine');
  assert.equal(body.expectedRevision,state.revision);
  const size=Buffer.byteLength(JSON.stringify(body.state),'utf8');
  assert.ok(size<=180*1024,'server state limit exceeded: '+size);
  assert.ok(Buffer.byteLength(options.body,'utf8')<=200*1024,'server request limit exceeded');
  state=JSON.parse(JSON.stringify(body.state));saves++;
  console.log('Confirmed-save simulation: '+size+' bytes, revision '+state.revision);
  return Response.json({ok:true,revision:state.revision});
};
const params={runOwnerId:userId,getCurrentEvolution:()=>state,isCurrentOwner:()=>true,reportId:'real-first-scan',report:{},analyzedGames:games.slice(0,45),scanMistakes:[],isOwnerAccount:false,ChessCtor:Chess,onStateUpdated:next=>{accepted=next;},onPublicOrenUpdated:()=>{throw Error('private account must not publish');}};
try{
  // Invalid PGN and unresolved color must never count toward the first playable model.
  const bad=evo.ingestDnaScanIntoEvolutionState(null,userId,{scanId:'bad',scanTimestampMs:1,analyzedGames:[{pgn:'not a chess game',playerColor:'white'},{pgn:games[0].pgn}]},Chess);
  assert.equal(bad.state.personalBot.active,null);
  assert.equal(bad.state.personalBot.processedFingerprints.length,0);
  const note=await evo.applyConfirmedDnaScanUpdate(params);
  assert.ok(accepted?.personalBot.active,'first bot not saved: '+note);
  assert.equal(saves,1);
  assert.equal(state.learnedGames.length,0,'wire state must not include PGNs');
  assert.equal(archive.size,45);
  const beforeBytes=Buffer.byteLength(JSON.stringify(accepted),'utf8'),afterBytes=Buffer.byteLength(JSON.stringify(state),'utf8');
  assert.ok(afterBytes<beforeBytes);
  console.log('FIRST V1 inline '+beforeBytes+' bytes; reference-only '+afterBytes+' bytes');
  assert.equal((await hydrateLearningState(userId,state,db)).learnedGames.length,45);
  assert.equal(state.personalBot.candidate,null,'approved candidate is not serialized twice');
  const snapshot=state.personalBot.active;
  const original=JSON.stringify(snapshot);
  assert.equal(snapshot.version,'v1');
  assert.ok(snapshot.styleProfile.games>=30);
  assert.ok(snapshot.holdout.positionsTested>0);
  assert.ok(Object.keys(snapshot.positionBook).length>0);
  assert.equal(snapshot.strengthMetric,null,'no engine evaluations in this archival PGN fixture');
  // Reload the serialized server payload; choose actual legal moves on both sides.
  for(const side of ['w','b']){
    const board=new Chess();
    let played=0;
    for(let ply=0;ply<100&&!board.isGameOver();ply++){
      const move=board.turn()===side?bot.chooseAdaptiveBotMove(board.fen(),snapshot,Chess,()=>0.6):board.moves({verbose:true})[0];
      assert.ok(move,'must choose a move in a nonterminal position');
      assert.ok(board.move({from:move.from,to:move.to,promotion:move.promotion||undefined}));
      played++;
    }
    assert.ok(played>=10);
    console.log('Legal play simulation '+side+': '+played+' plies'+(board.isGameOver()?' (game ended)':' (bounded test)'));
  }
  await evo.applyConfirmedDnaScanUpdate({...params,reportId:'repeat-first-scan'});
  assert.equal(state.personalBot.active.version,'v1');
  assert.equal(state.personalBot.processedFingerprints.length,45);
  for(const total of [100,500]){
    const from=archive.size;
    for(let i=from;i<total;i+=45){
      await evo.applyConfirmedDnaScanUpdate({...params,reportId:'batch-'+i,analyzedGames:games.slice(i,Math.min(i+45,total))});
    }
    assert.equal(archive.size,total,'all historical games must survive');
    assert.equal(state.personalBot.processedFingerprints.length,total);
    assert.equal(JSON.stringify(state.personalBot.active),original,'monthly collection must not change V1');
    const hydrated=await hydrateLearningState(userId,state,db);
    assert.equal(hydrated.learnedGames.length,60);
    assert.deepEqual(hydrated.personalBot.candidate,hydrated.personalBot.active);
    console.log('ARCHIVE '+total+' games; state '+Buffer.byteLength(JSON.stringify(state),'utf8')+' bytes');
  }
  const restoredGames=new Map();
  let cursor='';
  do {
    const page=await readLearningPage(userId,cursor,db);
    for(const game of page.games){assert.ok(!restoredGames.has(game.fingerprint));restoredGames.set(game.fingerprint,game);}
    cursor=page.next;
  }while(cursor);
  assert.equal(restoredGames.size,500);
  for(const game of games)assert.deepEqual(restoredGames.get(game.fingerprint),game);
  const saved=JSON.stringify(state);failArchive=true;
  await evo.applyConfirmedDnaScanUpdate({...params,reportId:'failed-archive'});
  assert.equal(JSON.stringify(state),saved,'failed archive must not commit state');
  console.log('PASS: 45/100/500 archived games, bounded state, lossless PGNs, legal V1 and failed-archive guard');
}finally{globalThis.fetch=originalFetch;}
