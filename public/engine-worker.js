importScripts('/vendor/wasm-engine.js');
let engine=null;
(async()=>{try{const buf=await fetch('/vendor/chessy-ai-fast.wasm').then(r=>r.arrayBuffer());engine=await WasmEngine.load(buf);postMessage('ready');}catch(e){postMessage({type:'boot-error',error:String(e)});}})();
function sqName(i){return 'abcdefgh'[i%8]+(8-Math.floor(i/8));}
function toUci(m){return m?sqName(m.from)+sqName(m.to)+(m.promotion?m.promotion.toLowerCase():''):null;}
function sqIndex(s){return 'abcdefgh'.indexOf(s[0])+(8-Number(s[1]))*8;}
function fromUci(u){return {from:sqIndex(u.slice(0,2)),to:sqIndex(u.slice(2,4)),promotion:u[4]?u[4].toUpperCase():null};}
// Best score among the other legal moves, as the mover's winning chance (0..100), or null if the budget ran
// out. Used to tell a "great" (only good) move apart. Every alternative gets a cheap shallow score; only the
// most promising few are searched deeper, which keeps the check to a fraction of a full search.
const GREAT_CANDIDATES=3;
function secondBestChance(fen,alternatives,bestUci,depth,moverTurn){
  const others=alternatives.filter(u=>u!==bestUci);
  if(!others.length) return null;
  engine.beginAnalysis(fen,{nodeLimit:60000,quiesce:true});
  const pov=r=>moverTurn==='w'?r.score:-r.score;
  const shallow=[];
  for(const u of others){
    const r=engine.searchRoot(fromUci(u),2,1);
    if(!r.complete) return null;
    shallow.push({u,score:pov(r)});
  }
  shallow.sort((a,b)=>b.score-a.score);
  const deep=Math.max(2,Math.min(4,depth-1));
  let top=-Infinity;
  for(const {u} of shallow.slice(0,GREAT_CANDIDATES)){
    const r=engine.searchRoot(fromUci(u),deep,1);
    if(!r.complete) return null;
    top=Math.max(top,pov(r));
  }
  return cpToWin(top);
}
function mateChance(m){ if(m==null)return null; return m>0?1:0; }
function cpToWin(cp){
  if(cp>=90000) return 100;
  if(cp<=-90000) return 0;
  return 50+50*(2/(1+Math.exp(-0.00368208*cp))-1);
}
// The coach's "why?": the engine's line (principal variation) from fen, as UCI moves, best move first.
// The same search limits as the review's best move, then the exact-root analysis copies that move's line.
const PV_MAX_PLIES=6;
function principalVariation(fen,plies){
  const n=Math.max(1,Math.min(PV_MAX_PLIES,Number(plies)||PV_MAX_PLIES));
  const best=engine.search(fen,{maxDepth:16,nodeLimit:250000,timeMs:0,quiesce:true});
  if(!best.move) return {pv:[],score:best.score,depth:best.depth};
  engine.beginAnalysis(fen,{nodeLimit:250000,quiesce:true});
  const r=engine.searchRoot(best.move,Math.max(n,best.depth||1),n);
  return r.complete?{pv:r.pv.map(toUci),score:r.score,depth:r.depth}:{pv:[toUci(best.move)],score:best.score,depth:best.depth};
}
// Screen legal roots cheaply, then give each candidate a separate search budget.
function variations(fen,moves){
  engine.beginAnalysis(fen,{nodeLimit:100000,quiesce:true});
  const sign=fen.split(' ')[1]==='w'?1:-1;
  const rank=(a,b)=>sign*(b.score-a.score);
  const candidates=moves.map(u=>({u,...engine.searchRoot(fromUci(u),2,2)})).filter(r=>r.complete).sort(rank).slice(0,3);
  return candidates.map(first=>{
    engine.beginAnalysis(fen,{nodeLimit:500000,quiesce:true});
    let best=first;
    for(let d=3;d<=12;d++){
      const r=engine.searchRoot(fromUci(first.u),d,d);
      if(!r.complete)break;
      best=r;
    }
    return {pv:best.pv.map(toUci),score:best.score,depth:best.depth};
  }).sort(rank);
}
self.onmessage=async(e)=>{const {id,fen,afterFen,mover,cachedBefore,cachedAfter,alternatives}=e.data||{}; if(!engine){postMessage({id,error:'Engine not ready'});return;} if(e.data.type==='root-comparison'){
  try{
    const depth=e.data.depth;
    if(![4,5].includes(depth)||!Array.isArray(alternatives)||alternatives.length>100)throw Error('unsupported comparison');
    engine.beginAnalysis(fen,{nodeLimit:500000,quiesce:true});
    const result=alternatives.map(u=>{
      const r=engine.searchRoot(fromUci(u),depth,2);
      if(!r.complete)throw Error('incomplete root');
      return {pv:r.pv.map(toUci),score:r.score,depth:r.depth};
    });
    postMessage({id,result});
  }catch(err){postMessage({id,error:String(err)});}
  return;
} if(e.data.type==='variations'){
  try{postMessage({id,result:variations(fen,alternatives)});}catch(err){postMessage({id,error:String(err)});}return;
} if(e.data&&e.data.type==='pv'){try{postMessage({id,result:principalVariation(fen,e.data.plies)});}catch(err){postMessage({id,error:String(err)});}return;} try{
  // cachedBefore is this exact position's search from the previous move's after-search (same FEN and limits), so it is reused instead of searched again.
  const best=(cachedBefore&&cachedBefore.fen===fen&&Number.isFinite(cachedBefore.score))?{score:cachedBefore.score,depth:cachedBefore.depth,cachedUci:cachedBefore.bestUci}:engine.search(fen,{maxDepth:16,nodeLimit:250000,timeMs:0,quiesce:true});
  if(!afterFen) throw new Error('Missing legal after-position');
  const after=(cachedAfter&&cachedAfter.fen===afterFen&&Number.isFinite(cachedAfter.score))?{score:cachedAfter.score,depth:cachedAfter.depth,cachedUci:cachedAfter.bestUci}:engine.search(afterFen,{maxDepth:16,nodeLimit:250000,timeMs:0,quiesce:true});
  const beforeScore=best.score;
  const afterScore=after.score;
  const bestUci=best.cachedUci!==undefined?best.cachedUci:toUci(best.move); const afterBestUci=after.cachedUci!==undefined?after.cachedUci:toUci(after.move); const playedUci=mover.from+mover.to+(mover.promotion||'');
  const bestWin=cpToWin(best.score); const beforeWin=cpToWin(beforeScore); const afterWin=cpToWin(afterScore);
  const moverTurn=fen.split(' ')[1]==='w'?'w':'b';
  const moverPovBest=(moverTurn==='w')?bestWin:100-bestWin;
  const moverPovBefore=(moverTurn==='w')?beforeWin:100-beforeWin;
  const moverPovAfter=(moverTurn==='w')?afterWin:100-afterWin;
  const isMateMove=(afterScore>=90000 && moverTurn==='w') || (afterScore<=-90000 && moverTurn==='b');
  const drop=(bestUci===playedUci || isMateMove || moverPovAfter>=99.9)?0:Math.max(0,(moverPovBest-moverPovAfter)/100);
  const moverSecondBestChance=(Array.isArray(alternatives)&&bestUci===playedUci&&!isMateMove)?secondBestChance(fen,alternatives,bestUci,best.depth||1,moverTurn):null;
  const classification=bestUci===playedUci?'best':drop<.02?'excellent':drop<.05?'good':drop<.10?'inaccuracy':drop<.25?'mistake':'blunder';
  postMessage({id,result:{bestUci,whiteChanceBefore:beforeWin,whiteChanceAfter:afterWin,whiteChanceBest:bestWin,afterBestUci,afterScore,bestScore:best.score,afterDepth:after.depth,moverSecondBestChance,drop,classification,depth:best.depth,isMateMove,explanation:classification==='best'?'מהלך מדויק מאוד.':classification==='blunder'?'המהלך איבד יתרון משמעותי.':classification==='mistake'?'המהלך החליש את העמדה.':'המהלך סביר, אבל יש אפשרות טובה יותר.'}});
 }catch(err){postMessage({id,error:String(err)});}};
