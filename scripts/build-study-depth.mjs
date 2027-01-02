// SPDX-License-Identifier: MIT
// Run manually after npm run build. No network, player games, or external engine.
import {readFileSync,writeFileSync} from 'node:fs';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import vm from 'node:vm';
import {Chess} from '../public/vendor/veyra-rules/chess-compat.js';
import {studyCatalog} from '../dist/src/study-catalog.js';
import {studyEco} from '../dist/src/study-eco.js';

const read=name=>JSON.parse(readFileSync('public/data/'+name+'.json','utf8'));
const key=line=>line.moves.map(([san])=>san).join(' ');
const square=i=>'abcdefgh'[i%8]+(8-Math.floor(i/8));
const index=s=>(8-Number(s[1]))*8+'abcdefgh'.indexOf(s[0]);
const decode=m=>({from:square(m.from),to:square(m.to),promotion:m.promotion?.toLowerCase()});
const encode=m=>({from:index(m.from),to:index(m.to),promotion:m.promotion?.toUpperCase()});

if(isMainThread){
  const catalog=studyEco(studyCatalog(read('repertoire')),read('study-eco'));
  const used=new Set(catalog.flatMap(op=>op.lines.map(key)));
  const reuse=process.argv.includes('--refine')?read('study-depth'):{};
  const jobs=[];
  for(const op of catalog){
    const lines=op.lines.map(key).sort();
    const leaves=lines.filter((s,i)=>!lines[i+1]?.startsWith(s+' '));
    for(const prefix of leaves)jobs.push({family:op.id,prefix,prior:reuse[op.id]?.[prefix],choices:leaves.length<3?4:leaves.length<7?2:1});
  }
  console.log('Local terminal routes',jobs.length);
  const chunks=await Promise.all([0,1].map(part=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:jobs.filter((_,i)=>i%2===part)});
    worker.once('error',reject);
    worker.once('message',resolve);
    worker.once('exit',code=>{if(code)reject(Error('worker exit '+code))});
  })));
  const data={};
  for(const {family,prefix,tails} of chunks.flat().sort((a,b)=>a.prefix<b.prefix?-1:a.prefix>b.prefix?1:0)){
    for(const tail of tails){
      const line=prefix+' '+tail;
      if(used.has(line))continue;
      used.add(line);
      (data[family]??={})[prefix]??=[];
      data[family][prefix].push(tail);
    }
  }
  writeFileSync('public/data/study-depth.json',JSON.stringify(data,null,1)+'\n');
  console.log('Families',Object.keys(data).length,'new sequences',Object.values(data).flatMap(x=>Object.values(x).flat()).length);
}else{
  const context=vm.createContext({WebAssembly,TextEncoder,TextDecoder,Uint8Array,performance});
  vm.runInContext(readFileSync('public/vendor/wasm-engine.js','utf8'),context);
  const engine=await context.WasmEngine.load(readFileSync('public/vendor/chessy-ai-fast.wasm'));
  const limits={nodeLimit:18000,quiesce:true};
  const cache=new Map();
  function position(san){
    let c=new Chess(),path='';
    for(const token of san){
      path+=' '+token;
      if(cache.has(path))c=new Chess(cache.get(path));
      else{
        if(c.move(token).san!==token)throw Error('Bad prefix '+path);
        cache.set(path,c.fen());
      }
    }
    return c;
  }
  function best(c){
    const fen=c.fen();
    const result=engine.search(fen,{...limits,maxDepth:4,timeMs:0});
    if(!result.move)throw Error('No legal continuation '+fen);
    // Recalculate after each pair to avoid playing an entire shallow horizon.
    if(result.depth<3)return [result.move];
    engine.beginAnalysis(fen,limits);
    const root=engine.searchRoot(result.move,result.depth,2);
    return root.complete?root.pv:[result.move];
  }
  function alternatives(c,count){
    if(count===1)return [best(c)];
    const sign=c.turn()==='w'?1:-1, ranked=[];
    for(const move of c.moves({verbose:true})){
      engine.beginAnalysis(c.fen(),limits);
      const r=engine.searchRoot(encode(move),3,2);
      if(r.complete)ranked.push({pv:r.pv,score:r.score*sign});
    }
    ranked.sort((a,b)=>b.score-a.score);
    return ranked.length?ranked.filter(r=>r.score>=ranked[0].score-60).slice(0,count).map(r=>r.pv):[best(c)];
  }
  const results=[];
  function cycle(prefix,tail){
    const moves=prefix.concat(tail);
    for(let end=prefix.length+1;end<=moves.length;end++){
      for(let n=4;n*2<=end;n+=2){
        if(moves.slice(end-n,end).join(' ')===moves.slice(end-n*2,end-n).join(' '))return end-n-prefix.length;
      }
    }
    return null;
  }
  for(const {family,prefix,choices,prior} of workerData){
    if(prior&&prior.every(t=>cycle(prefix.split(' '),t.split(' '))===null)){
      results.push({family,prefix,tails:prior});
      continue;
    }
    const san=prefix.split(' '), board=position(san);
    if(board.isGameOver())continue;
    const tails=[];
    const limit=Math.max(6,20-san.length);
    function extend(c,pv,start=[]){
      const tail=start.slice();
      while(tail.length<limit&&!c.isGameOver()){
        if(!pv.length)pv=best(c);
        const move=c.move(decode(pv.shift()));
        tail.push(move.san);
      }
      const path=tail.join(' ');
      if(!tails.includes(path))tails.push(path);
    }
    if(prior)tails.push(...prior);
    else for(const pv of alternatives(board,choices))extend(new Chess(board.fen()),pv);
    // A forced reply is no reason to train a losing alternative. Branch
    // later in the main continuation instead, with the same score filter.
    if(choices===4&&tails.length<choices){
      const c=new Chess(board.fen()),start=[];
      for(const token of tails[0].split(' ').slice(0,limit-2)){
        c.move(token);
        start.push(token);
        if(c.isGameOver())break;
        for(const pv of alternatives(c,choices)){
          if(tails.length>=choices)break;
          const alt=new Chess(c.fen());
          const san=alt.move(decode(pv[0])).san;
          if(san!==tails[0].split(' ')[start.length])extend(new Chess(c.fen()),pv,start);
        }
        if(tails.length>=choices)break;
      }
    }
    // Avoid teaching a mechanical repetition. Try a near-equal alternative
    // before the repeated sequence and validate the resulting line again.
    for(let i=0;i<tails.length;i++){
      const tokens=tails[i].split(' '),repeat=cycle(san,tokens);
      if(repeat===null)continue;
      let replacement;
      for(let j=Math.max(0,repeat);j>=0&&!replacement;j--){
        const start=tokens.slice(0,j),fen=position(san.concat(start)).fen();
        for(const pv of alternatives(new Chess(fen),4)){
          if(new Chess(fen).move(decode(pv[0])).san===tokens[j])continue;
          const size=tails.length;
          extend(new Chess(fen),pv,start);
          if(tails.length===size)continue;
          const candidate=tails.pop();
          if(cycle(san,candidate.split(' '))===null){replacement=candidate;break}
        }
      }
      if(!replacement)throw Error('No substitute for repetition '+prefix);
      tails[i]=replacement;
    }
    results.push({family,prefix,tails});

  }
  parentPort.postMessage(results);
}
