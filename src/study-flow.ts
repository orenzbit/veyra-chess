import {coreLines} from './opening-core.mjs';
import {replay, type Step} from './opening-path.js';

export function units(op:any) {
  const core=new Set(coreLines({lines:op.lines.filter(l=>!l.studySource)}));
  const rank=(l:any)=>l.studySource==='game'?-1:!l.studySource?0:l.studySource==='practice'?2:1;
  return [...op.lines].sort((a,b)=>rank(a)-rank(b) || Number(core.has(b))-Number(core.has(a)) ||
    a.moves.length-b.moves.length);
}
export function decisions(Chess:any,op:any,line:any) {
  const steps=replay(Chess,line.moves.map(m=>m[0]));
  return steps.flatMap((step:Step,i:number)=>step.color===(line.studyColor||op.color)?
    [{...step,reply:steps[i+1] as Step|undefined}]:[]);
}
export type Phase='learn'|'ready'|'practice'|'hard'|'recall'|'done';
export type Run={phase:Phase,index:number,hard:number[],hint:number,cost:number,wrong:string};
export function initial(start=0):Run {
  return {phase:'learn',index:start,hard:[],hint:0,cost:0,wrong:''};
}
export function restore(raw:string|null,n:number):Run|null {
  try {
    const s=JSON.parse(raw||'null');
    const valid=(i:number)=>Number.isInteger(i)&&i>=0&&i<n;
    if(!s || !['learn','ready','practice','hard','recall'].includes(s.phase) || !valid(s.index)
      || !Array.isArray(s.hard)||!s.hard.every(valid)||new Set(s.hard).size!==s.hard.length
      || (s.phase==='hard' && s.hard[0]!==s.index)||![0,1,2,3].includes(s.hint)
      || !Number.isSafeInteger(s.cost)||s.cost<0||typeof s.wrong!=='string'
      || (s.wrong&&!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(s.wrong)))return null;
    return s;
  } catch {return null;}
}
export function help(s:Run,wrong=''):Run {
  if(s.phase==='done'||s.phase==='ready'||(!wrong&&(s.hint>=3||s.wrong||s.phase==='learn')))return s;
  const hard=s.hard.includes(s.index)?s.hard:[...s.hard,s.index];
  return wrong?{...s,hard,wrong}:{...s,hard,hint:s.hint+1,cost:s.cost+1};
}
export function advance(s:Run,n:number,start=0):Run {
  const clean={...s,hint:0,wrong:''};
  if(s.phase==='done') return s;
  if(s.phase==='ready')return {...clean,phase:'practice',index:start};
  if(s.phase==='hard'){
    const hard=s.hard.slice(1);
    if(s.hint||s.wrong)hard.push(s.index);
    return {...clean,hard,index:hard[0]??0,phase:hard.length?'hard':'recall'};
  }
  if(s.index+1<n)return {...clean,index:s.index+1};
  if(s.phase==='learn')return {...clean,phase:'ready',index:start};
  if(s.hard.length)return {...clean,phase:'hard',index:s.hard[0]};
  return {...clean,index:0,phase:s.phase==='practice'?'recall':'done'};
}
export function streak(times:number[],now=new Date()){
  const days=new Set(times.map(t=>new Date(t).toDateString()));
  const day=new Date(now);
  if(!days.has(day.toDateString()))day.setDate(day.getDate()-1);
  let n=0;
  while(days.has(day.toDateString())){n++;day.setDate(day.getDate()-1);}
  return n;
}
