// SPDX-License-Identifier: MIT
import {SAN} from './personal-opening-source.js';
import {readBoard,attacksFrom} from './coach-explain.js';
import type {Step} from './opening-path.js';

const pathOf=(line:any)=>line.moves.map(([move])=>move).join(' ');

// Only attach continuations published for a known local route. The personal
// catalogue already contains the local routes matching each verified anchor.
export function depthChapters(courses:any[],raw:unknown){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return [];
  const byPath=new Map<string,string[][]>();
  for(const course of courses){
    if(course.personal)continue;
    const entries=raw[course.id];
    if(!entries||typeof entries!=='object')continue;
    for(const line of course.lines){
      const path=pathOf(line),tails=entries[path];
      if(!Array.isArray(tails))continue;
      const valid:string[][]=[];
      for(const tail of new Set(tails)){
        if(typeof tail!=='string'||tail.length>140)continue;
        const tokens=tail.split(' ');
        if(tokens.length<=20&&tokens.every(token=>SAN.test(token)))valid.push(tokens);
      }
      if(valid.length)byPath.set(path,valid);
    }
  }
  // A shared route may be catalogued under two different starting points.
  // Index the one published line at every otherwise uncovered terminal prefix.
  const uncovered=new Set<string>();
  for(const course of courses){
    if(course.personal)continue;
    const paths=course.lines.map(pathOf).sort();
    paths.forEach((path,i)=>{
      if(!byPath.has(path)&&!paths[i+1]?.startsWith(path+' '))uncovered.add(path);
    });
  }
  for(const [path,tails] of byPath){
    for(const tail of tails){
      const moves=path.split(' ').concat(tail);
      let key='';
      for(let i=0;i<moves.length-1;i++){
        key=key?key+' '+moves[i]:moves[i];
        if(uncovered.delete(key))byPath.set(key,[moves.slice(i+1)]);
      }
    }
  }
  const chapters=[];
  for(const course of courses){
    if(course.personal&&!course.personal.anchors.length)continue;
    const lines=[],seen=new Set<string>(),added=new Set<string>();
    for(const line of course.lines){
      const prefix=pathOf(line),tails=byPath.get(prefix);
      if(!tails||seen.has(prefix))continue;
      seen.add(prefix);
      for(const tail of tails){
        const start=line.moves.length;
        const color=course.personal?course.color:line.studyColor||course.color;
        if(tail.length===1&&color!==(start%2?'b':'w'))continue;
        const moves=[...line.moves,...tail.map(s=>[s])];
        const id='extend-'+moves.map(m=>m[0]).join('_');
        if(added.has(id))continue;
        added.add(id);
        lines.push({moves,id,eco:line.eco,
          name:line.name,
          studySource:'depth',studyStart:start,studyColor:color,studyBase:line.studyBase||line.id});
      }
    }
    const totals=new Map<string,number>(),order=new Map<string,number>();
    for(const l of lines)totals.set(l.name,(totals.get(l.name)||0)+1);
    for(const l of lines){
      const n=(order.get(l.name)||0)+1;
      order.set(l.name,n);
      if(totals.get(l.name)>1)l.name+=' · Continuation '+n;
    }
    if(lines.length)chapters.push({...course,id:'depth-'+course.id,depthOf:course.id,lines});
  }
  return chapters;
}

// Keep every index absolute so an error during full recall, including an
// error in the original line, always replays the right position.
export function focusStart(line:any){
  if(line.studySource!=='depth')return 0;
  return Math.floor((line.studyStart+(line.studyColor==='w'?1:0))/2);
}

export function depthIdea(Chess:any,step:Step){
  if(step.san.endsWith('#'))return 'חפשו דרך לסגור את כל דרכי המילוט של המלך.';
  if(step.san.endsWith('+'))return 'חפשו שח שמחייב את היריב להגיב מיד.';
  if(step.san.startsWith('O-O'))return 'העבירו את המלך למחסה והכניסו את הצריח למשחק.';
  if(step.uci.length===5)return 'בדקו איזה כלי כדאי לקבל בהכתרה.';
  const board=readBoard(new Chess(step.after));
  const attacks=attacksFrom(board,step.to);
  const target=attacks.find(s=>board.get(s)?.type==='q'&&board.get(s).color!==step.color);
  if(target)return 'חפשו דרך לאיים על המלכה ב־'+target+'.';
  if(step.captured)return 'לפני החילוף בדקו מי יוכל ללכוד בחזרה.';
  const center=attacks.find(s=>['e4','e5','d4','d5'].includes(s));
  if(center)return 'שימו לב לשליטה במשבצת המרכזית '+center+'.';
  const ally=attacks.find(s=>board.get(s)?.color===step.color&&board.get(s).type!=='k');
  if(ally)return 'בדקו איך אפשר לתמוך בכלי שב־'+ally+'.';
  return 'חפשו דרך להגביר את הנוכחות באגף ה'+('abcd'.includes(step.to[0])?'מלכה.':'מלך.');
}
