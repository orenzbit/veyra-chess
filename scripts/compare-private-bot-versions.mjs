// Compare released selectors on deterministic validation positions, without opening the final set.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';
import { Chess } from '../public/vendor/veyra-rules/chess-compat.js';
import { chooseAdaptiveBotMove, positionKeyFromFen } from '../dist/src/past-you-bot.js';
import { createEngine } from './review-benchmark.mjs';
import { readArchive } from './private-monthly/store.mjs';

const {values} = parseArgs({options:{original:{type:'string'},pr:{type:'string'},db:{type:'string'},month:{type:'string',default:'2026-10'}}});
const moduleAt = (root,name) => import(pathToFileURL(resolve(root,'dist/src',name+'.js')).href);
const profileAt = root => JSON.parse(readFileSync(join(root,'public/data/bots/orenzbit.json'),'utf8'));
const original = await moduleAt(values.original,'bot-engine');
const pr = await moduleAt(values.pr,'past-you-bot');
const firstProfile=profileAt(values.original), prProfile=profileAt(values.pr);
const previous=pr.buildPublicOrenBaselineSnapshots({...prProfile,holdoutPositions:[]},Chess).activeOren;
const db = new DatabaseSync(values.db,{readOnly:true});
const latest = readArchive(db,values.month);
assert(latest);
const hash = s=>createHash('sha256').update(s).digest();
const games=db.prepare("select id,data from games where split='validation' and month<=? order by id").all(values.month)
  .filter(g=>hash('monthly-calibration-v1:'+g.id)[0]>=51)
  .sort((a,b)=>hash('comparison-v1:'+a.id).compare(hash('comparison-v1:'+b.id)));
db.close();
const sample=[],counts={opening:0,middle:0,end:0};
for(const game of games){
  const rows=JSON.parse(game.data).decisions;
  const phase=Object.keys(counts).filter(k=>counts[k]<40 && rows.some(r=>r.phase===k))
    .sort((a,b)=>counts[a]-counts[b])[0];
  if(!phase) continue;
  const eligible=rows.filter(r=>r.phase===phase);
  sample.push(eligible[hash('position:'+game.id).readUInt32BE()%eligible.length]);
  counts[phase]++;
  if(sample.length===120) break;
}
assert.equal(sample.length,120);
const engine=await createEngine(process.cwd());
const reviews=new Map();
const rounds=8;
function chooseOriginal(row,rng){
  const saved=Math.random;
  try {
    Math.random=rng;
    return original.chooseBotMoveTimed(new Chess(row.fen),firstProfile,Chess,{deadlineAt:10000,now:()=>0}).move;
  } finally {Math.random=saved;}
}
const pickers=[
  ['original',chooseOriginal],
  ['pr168',(row,rng)=>pr.chooseAdaptiveBotMove(row.fen,previous,Chess,rng)],
  ['monthly',(row,rng)=>chooseAdaptiveBotMove(row.fen,latest,Chess,rng)],
];
for(const [name,pick] of pickers){
  const stats={};
  for(const [i,row] of sample.entries()){
    const chosen=new Map();
    let first;
    for(let j=0;j<rounds;j++){
      let seed=hash('choice:'+i+':'+j).readUInt32BE();
      const rng=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
      const mv=pick(row,rng);
      const uci=mv.from+mv.to+(mv.promotion||'');
      if(j===0) first=mv;
      chosen.set(uci,(chosen.get(uci)||0)+1);
    }
    const board=new Chess(row.fen), actual=board.move(first), key=row.fen+'|'+actual.lan;
    if(!reviews.has(key)) reviews.set(key,await engine({id:'benchmark',fen:row.fen,afterFen:board.fen(),mover:first}));
    const mistake=['mistake','blunder','miss'].includes(reviews.get(key).classification);
    const match=(chosen.get(row.uci)||0)/rounds;
    // Unbiased estimate of sum(p^2) from distinct pairs of sampled moves.
    const concentration=[...chosen.values()].reduce((s,n)=>s+n*(n-1),0)/(rounds*(rounds-1));
    const groups=['all',row.phase];
    if(!latest.positionBook[positionKeyFromFen(row.fen)]) groups.push('novel');
    for(const k of groups){
      const group=stats[k]||={positions:0,matches:0,errors:0,brier:0};
      group.positions++;group.matches+=match;group.errors+=Number(mistake);group.brier+=1-2*match+concentration;
    }
  }
  for(const group of Object.values(stats)){
    group.matchPct=+(100*group.matches/group.positions).toFixed(2);
    group.brier=+(group.brier/group.positions).toFixed(3);
    delete group.matches;
  }
  console.log(JSON.stringify({name,rounds,stats}));
}
