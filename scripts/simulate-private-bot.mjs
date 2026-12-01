// Offline experiment. Candidates exist only in memory; this command never publishes a version.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { Chess } from '../public/vendor/veyra-rules/chess-compat.js';
import { stableCourseGameId, courseGameSplit } from '../dist/src/course-game-identity.js';
import { buildVersionedPlayerBot, chooseAdaptiveBotMove, buildPublicOrenBaselineSnapshots, positionKeyFromFen } from '../dist/src/past-you-bot.js';
import { performance } from 'node:perf_hooks';
const training=[],validation=[],ids=new Set();
const replay=game=>{const board=new Chess();board.loadPgn(game.pgn);return board.history({verbose:true});};
for(const file of fs.readdirSync('.').filter(f=>/^orenzbit-\d{4}-\d{2}\.pgn$/.test(f)).sort()){
 for(const pgn of fs.readFileSync(file,'utf8').split(/(?=^\[Event\s)/m).filter(x=>x.trim())){
  const headers=Object.fromEntries([...pgn.matchAll(/^\[(\w+) "([^"]*)"\]/gm)].map(m=>[m[1],m[2]]));
  const game={pgn,date:(headers.UTCDate||headers.Date).replace(/\./g,'-'),playerColor:headers.White.toLowerCase()==='orenzbit'?'white':'black'};
  game.id=stableCourseGameId(game);
  const split=courseGameSplit(game);
  if(split==='final'||ids.has(game.id))continue;
  ids.add(game.id);
  if(split==='train'&&game.date<'2026-09-01')training.push(game);
  if(split==='validation'&&game.date>='2026-09-01')validation.push(game);
 }
}
const samples=[];
for(const game of validation.sort((a,b)=>a.id.localeCompare(b.id))){
 let hist;try{hist=replay(game);}catch{continue;}
 if(!hist.length)continue;
 const board=new Chess(),turn=game.playerColor==='white'?'w':'b', decisions=[];
 for(let i=0;i<hist.length;i++){
  const m=hist[i],fen=board.fen();
  if(m.color===turn)decisions.push({fen,uci:m.from+m.to+(m.promotion||''),phase:(fen.split(' ')[0].match(/[nbrqNBRQ]/g)||[]).length<=6?'end':i<20?'opening':'middle'});
  board.move(m.san);
 }
 if(decisions.length)samples.push(decisions);
 if(samples.length===60)break;
}
const profile=JSON.parse(fs.readFileSync('public/data/bots/orenzbit.json','utf8'));
// The builder may score public historic test positions. No such input is supplied here.
const {activeOren:baseline}=buildPublicOrenBaselineSnapshots({...profile,holdoutPositions:[]},Chess);
const versions=[baseline],counts=[0],times=[0];
for(const month of ['2026-05','2026-07','2026-08']){
 const eligible=training.filter(g=>g.date.slice(0,7)<=month).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
 // A bounded recent cohort makes this inexpensive to rerun on a laptop.
 const cohort=[];
 for(const g of eligible){try{if(replay(g).length>=4)cohort.push(g);}catch{} if(cohort.length===64)break;}
 const start=performance.now();
 versions.push(buildVersionedPlayerBot(cohort,{id:'private-simulation-'+month,version:month,name:'אורן · '+month,eraTag:'current',explicitHoldoutGames:[],ChessCtor:Chess}));
 counts.push(cohort.length);times.push(Math.round(performance.now()-start));
}
function seed(n){let x=n>>>0;return ()=>((x=Math.imul(1664525,x)+1013904223>>>0)/4294967296);}
function score(snap){
 const byGame=[],phase={},r=seed(168);
 const cache=new Map();
 for(const rows of samples){
  let sum=0;
  for(const {fen,uci,phase:stage} of rows){
   // The live selector is piecewise constant between weighted-book boundaries
   // (or the fallback 25% boundary). Integrate using one live call per interval.
   const key=positionKeyFromFen(fen);
   let distribution=cache.get(key);
   if(!distribution){
    const entries=snap.positionBook[key]||[];
    const weights=entries.length?entries.map(e=>e.weight):[1,3];
    const total=weights.reduce((a,b)=>a+b,0);
    let cursor=0;distribution=new Map();
    for(const w of weights){const u=(cursor+w/2)/total;cursor+=w;const m=chooseAdaptiveBotMove(fen,snap,Chess,()=>u);if(!m)continue;const k=m.from+m.to+(m.promotion||'');distribution.set(k,(distribution.get(k)||0)+w/total);}
    cache.set(key,distribution);
   }
   const p=distribution.get(uci)||0;sum+=p;
   const group=phase[stage]||={sum:0,n:0};group.sum+=p;group.n++;
  }
  byGame.push({sum,n:rows.length});
 }
 const mean=byGame.reduce((s,g)=>s+g.sum,0)/byGame.reduce((s,g)=>s+g.n,0);
 return {mean,byGame,phase:Object.fromEntries(Object.entries(phase).map(([k,v])=>[k,{n:v.n,pct:+(100*v.sum/v.n).toFixed(2)}]))};
}
const scored=versions.map(score),reports=[];
for(let i=0;i<scored.length;i++){
 const s=scored[i],prev=scored[i-1];let ci;
 if(prev){const ds=[],r=seed(168);for(let j=0;j<1000;j++){let d=0,n=0;for(let k=0;k<samples.length;k++){const a=Math.floor(r()*samples.length);d+=s.byGame[a].sum-prev.byGame[a].sum;n+=s.byGame[a].n;}ds.push(100*d/n);}ds.sort((a,b)=>a-b);ci=[ds[24],ds[974]].map(x=>+x.toFixed(2));}
 reports.push({version:i?versions[i].version:'public baseline',train:counts[i],buildMs:times[i],games:samples.length,decisions:s.byGame.reduce((a,g)=>a+g.n,0),meanPct:+(100*s.mean).toFixed(2),deltaPp:prev?+(100*(s.mean-prev.mean)).toFixed(2):null,ci,phase:s.phase});
}
assert.equal(samples.length,60);
console.log(JSON.stringify(reports,null,2));
if(process.env.VEYRA_SIMULATION_DIR){fs.writeFileSync(process.env.VEYRA_SIMULATION_DIR+'/bot-results.json',JSON.stringify(reports));fs.writeFileSync(process.env.VEYRA_SIMULATION_DIR+'/private-snapshots.json',JSON.stringify(versions.slice(1)));}
