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
const raw=await readFile(new URL('../orenzbit-2026-10.pgn',import.meta.url),'utf8');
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
  ids.add(id);games.push({...game,id,fingerprint:id});
  if(games.length===45)break;
}
assert.equal(games.length,45,'must use 45 genuine recorded games, not synthetic PGNs');
const userId='first-bot-real-games';
let state=evo.createEmptyEvolutionState(userId),accepted=null,saves=0;
const originalFetch=globalThis.fetch;
globalThis.fetch=async (url,options={})=>{
  if(String(url).includes('action=mine'))return Response.json({ok:true,isOwner:false,state,revision:state.revision});
  const body=JSON.parse(options.body);
  assert.equal(body.action,'save-mine');
  assert.equal(body.expectedRevision,state.revision);
  const size=Buffer.byteLength(JSON.stringify(body.state),'utf8');
  assert.ok(size<=180*1024,'server state limit exceeded: '+size);
  assert.ok(Buffer.byteLength(options.body,'utf8')<=200*1024,'server request limit exceeded');
  state=JSON.parse(JSON.stringify(body.state));saves++;
  console.log('Confirmed-save simulation: '+size+' bytes, revision '+state.revision);
  return Response.json({ok:true,revision:state.revision});
};
const params={runOwnerId:userId,getCurrentEvolution:()=>state,isCurrentOwner:()=>true,reportId:'real-first-scan',report:{},analyzedGames:games,scanMistakes:[],isOwnerAccount:false,ChessCtor:Chess,onStateUpdated:next=>{accepted=next;},onPublicOrenUpdated:()=>{throw Error('private account must not publish');}};
try{
  // Invalid PGN and unresolved color must never count toward the first playable model.
  const bad=evo.ingestDnaScanIntoEvolutionState(null,userId,{scanId:'bad',scanTimestampMs:1,analyzedGames:[{pgn:'not a chess game',playerColor:'white'},{pgn:games[0].pgn}]},Chess);
  assert.equal(bad.state.personalBot.active,null);
  assert.equal(bad.state.personalBot.processedFingerprints.length,0);
  const note=await evo.applyConfirmedDnaScanUpdate(params);
  assert.ok(accepted?.personalBot.active,'first bot not saved: '+note);
  assert.equal(saves,1);
  assert.equal(state.learnedGames.length,45);
  const snapshot=state.personalBot.active;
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
  console.log('PASS: 45 archived games -> confirmed client save -> serialized playable V1 -> no duplicate training on repeat');
}finally{globalThis.fetch=originalFetch;}
