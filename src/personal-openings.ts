// SPDX-License-Identifier: MIT
import type {ArchivedGame,ArchiveProvider} from './game-archive.js';
import type {PersonalOpening} from './personal-opening-detect.js';
import {MAX_PLIES,SAN,openingLabel} from './personal-opening-source.js';

export type Scope={owner:string,provider:ArchiveProvider,name:string};
type State={seen:Record<string,string>,entries:Record<string,PersonalOpening>};
const empty=():State=>({seen:{},entries:{}});
export const scopeKey=(s:Scope)=>'veyra.imports.v1/'+[s.owner,s.provider,s.name.trim().toLowerCase()].map(encodeURIComponent).join('/');
const gameKey=(id:string)=>'g/'+id;
const pending='?';
const active=new Set<string>();
const legalShape=(moves:any)=>Array.isArray(moves)&&moves.length>0&&moves.length<=MAX_PLIES&&
  moves.every(x=>typeof x==='string'&&SAN.test(x));
function valid(r:PersonalOpening,scope:Scope){
  return r && r.provider===scope.provider && ['w','b'].includes(r.color) && openingLabel(r.name)===r.name && !!r.name &&
    legalShape(r.moves) && (r.color==='w'||r.moves.length>=2) && typeof r.family==='string' &&
    Array.isArray(r.anchors) && r.anchors.every(x=>typeof x==='string'&&legalShape(x.split(' '))) &&
    typeof r.eco==='string' && (!r.eco||/^[A-E]\d{2}$/.test(r.eco)) &&
    (!r.mentor||typeof r.mentor.id==='string'&&Number.isInteger(r.mentor.plies));
}
function load(scope:Scope):State {
  const raw=localStorage.getItem(scopeKey(scope));
  if(!raw)return empty();
  const state=JSON.parse(raw);
  if(!state?.seen||!state.entries||typeof state.seen!=='object'||typeof state.entries!=='object')
    throw Error('Invalid personal openings');
  for(const [id,r] of Object.entries(state.entries))
    if(!valid(r as PersonalOpening,scope))delete state.entries[id];
  return state;
}
export function savedOpenings(scope:Scope){
  try{return scope.name?load(scope):empty()}catch{return empty()}
}
export function fromGame(state:State,id:string){
  return state.entries[state.seen[gameKey(id)]];
}
export type ScopedOpening=PersonalOpening & {profile?:string};
export function courseId(r:ScopedOpening){
  return ['mine',r.provider,encodeURIComponent(r.profile||''),r.color,r.anchors.length?'local':'site',encodeURIComponent(r.name)].join('-');
}
export const unitId=(r:PersonalOpening)=>'played-'+r.moves.join('_');

function runWorker(games:ArchivedGame[]):Promise<PersonalOpening[]> {
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./personal-opening-worker.js',import.meta.url),{type:'module'});
    const stop=()=>{clearTimeout(timer);worker.terminate()};
    const fail=()=>{stop();reject(Error('Opening lookup unavailable'))};
    const timer=setTimeout(fail,90000);
    worker.onerror=worker.onmessageerror=fail;
    worker.onmessage=({data})=>{
      if(!Array.isArray(data)||data.length!==games.length)return fail();
      stop();resolve(data);
    };
    worker.postMessage(games.map(({pgn,source,playerColor,playerColorKnown,result,openingUrl})=>
      ({pgn:pgn.slice(0,65536),source,playerColor,playerColorKnown,result,openingUrl})));
  });
}

// Called only from a successful network import. Cache restores are exclusion evidence.
// Persist pending IDs before replacing the archive cache so a failed job can be retried.
export async function importOpenings(scope:Scope,games:ArchivedGame[],previousIds:string[],detect=runWorker) {
  if(!scope.name)return;
  const key=scopeKey(scope),state=load(scope);
  for(const id of previousIds)if(id?.startsWith(scope.provider+':'))state.seen[gameKey(id)]??='';
  const todo=new Map<string,ArchivedGame>();
  for(const game of games){
    const id=gameKey(game.id);
    if(game.source!==scope.provider||!game.id||active.has(key+'/'+id)||(id in state.seen&&state.seen[id]!==pending))continue;
    todo.set(id,game);
    state.seen[id]=pending;
  }
  localStorage.setItem(key,JSON.stringify(state));
  if(!todo.size)return;
  const jobs=[...todo.keys()].map(id=>key+'/'+id);
  jobs.forEach(id=>active.add(id));
  let result:PersonalOpening[];
  try{result=await detect([...todo.values()]);}
  finally{jobs.forEach(id=>active.delete(id));}
  // Re-read after background work so overlapping batches cannot erase other imports.
  const updated=load(scope);
  [...todo.keys()].forEach((id,i)=>{
    if(updated.seen[id]!==pending)return;
    const match=result[i];
    if(match&&!valid(match,scope))throw Error('Invalid result');
    const ref=match?courseId(match)+'/'+unitId(match):'';
    if(match)updated.entries[ref]=match;
    updated.seen[id]=ref;
  });
  localStorage.setItem(key,JSON.stringify(updated));
}
