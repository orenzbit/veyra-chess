// SPDX-License-Identifier: MIT
import {courseId,unitId,type ScopedOpening} from './personal-openings.js';

// Keep the game's actual order first. Reuse each available continuation, including
// practice and traps, once, without changing the original course or its completion IDs.
export function withPersonalCourses(catalog:any[],records:ScopedOpening[]=[]){
  if(!records.length)return catalog;
  const groups=new Map<string,ScopedOpening[]>();
  for(const r of records){
    const id=courseId(r);
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push(r);
  }
  const continuations=new Map<string,any[]>();
  for(const record of records)for(const san of record.anchors)continuations.set(san,[]);
  for(const op of catalog)for(const line of op.lines){
    let path='';
    const san=line.moves.map(m=>m[0]).join(' ');
    for(const [move] of line.moves){
      path=path?path+' '+move:move;
      continuations.get(path)?.push({op,line,san});
    }
  }
  const courses=[];
  for(const [id,group] of groups){
    const first=group[0],seen=new Set<string>(),lines:any[]=[];
    for(const r of group){
      const san=r.moves.join(' ');
      if(seen.has(san))continue;
      seen.add(san);
      lines.push({id:unitId(r),name:r.name,moves:r.moves.map(m=>[m]),eco:r.eco,personal:r,studySource:'game'});
    }
    let family=first.family;
    for(const anchor of new Set(group.flatMap(r=>r.anchors))){
      for(const {op,line,san} of continuations.get(anchor)||[]){
        if(!family||san===anchor)family=op.id;
        if(seen.has(san)||(first.color==='b'&&line.moves.length<2))continue;
        seen.add(san);
        lines.push({...line,id:'more-'+op.id+'-'+line.id,studySource:line.studySource||'authored',studyColor:first.color});
      }
    }
    courses.push({id,name:first.name,eco:first.eco,color:first.color,personal:first,family,lines});
  }
  return [...catalog,...courses];
}
