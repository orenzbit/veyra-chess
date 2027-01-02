// SPDX-License-Identifier: MIT
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {Chess} from '../public/vendor/veyra-rules/chess-compat.js';
import {studyEco} from '../dist/src/study-eco.js';
import {studyCatalog} from '../dist/src/study-catalog.js';
import {withPersonalCourses} from '../dist/src/personal-opening-study.js';
import {depthChapters,focusStart,depthIdea} from '../dist/src/study-depth.js';
import {advance,initial,restore,help,decisions,units} from '../dist/src/study-flow.js';

const load=file=>JSON.parse(readFileSync('dist/data/'+file+'.json','utf8'));
const raw=load('study-depth'),base=studyEco(studyCatalog(load('repertoire')),load('study-eco'));
const source=JSON.stringify(base),chapters=depthChapters(base,raw);
const paths=op=>op.lines.map(l=>l.moves.map(m=>m[0]).join(' '));
const original=new Set(base.flatMap(paths)),all=new Set(),published=new Set();
assert.equal(chapters.length,base.length);
assert.ok(chapters.length>=153);
assert.equal(source,JSON.stringify(base));
assert.deepEqual(depthChapters(base,[]),[]);
assert.deepEqual(depthChapters(base,{unknown:{invented:['a3']}}),[]);
const record={provider:'lichess',profile:'fixture',color:'b',name:'Najdorf Variation',
  moves:'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'.split(' '),family:'sicilian'};
const anchor=record.moves.join(' ');
const mine=withPersonalCourses(base,[{...record,anchors:[anchor]},{...record,name:'Site only',anchors:[]}]);
const personal=depthChapters(mine,raw).filter(o=>o.personal);
assert.equal(personal.length,1);
assert.ok(personal[0].lines.length>1);
assert.ok(paths(personal[0]).every(s=>s.startsWith(anchor+' ')));
assert.ok(personal[0].lines.every(l=>l.studyColor==='b'));
console.log('PASS verified personal continuations',personal[0].lines.length,'and no site-only extension');

for(const [family,data] of Object.entries(raw)){
  const parents=new Set(paths(base.find(o=>o.id===family)));
  for(const [prefix,tails] of Object.entries(data)){
    assert.ok(parents.has(prefix),family);
    for(const tail of tails){
      const full=prefix+' '+tail;
      assert.ok(!published.has(full)&&!original.has(full),full);
      published.add(full);
    }
  }
}
let plies=0,exercises=0,short=0,terminal=0;
const colors=new Set(),ideas=new Set();
const report=['# תרגילי המשך לפי משפחת פתיחה','',
  'העמודות מציגות יחידות קיימות, תרגילים זמינים, מספר חצאי המסעים בקו המלא ומספר החלטות בתרגול המקוצר. אותו תרגיל יכול להשתייך ליותר ממשפחה אחת. ספירת הרצפים הייחודיים מופיעה בסוף.',
  '', '|Opening|יחידות קיימות|תרגילי המשך|אורך מלא|החלטות בתרגול|','|---|---:|---:|---:|---:|'];
const range=a=>Math.min(...a)+'–'+Math.max(...a);
for(const op of base){
  const chapter=chapters.find(c=>c.depthOf===op.id);
  const routes=paths(op).sort(),deep=paths(chapter);
  const leaves=routes.filter((s,i)=>!routes[i+1]?.startsWith(s+' '));
  for(const leaf of leaves){
    if(leaf.split(' ').length<16)short++;
    if(!deep.some(s=>s.startsWith(leaf+' '))){
      const c=new Chess();
      for(const m of leaf.split(' '))c.move(m);
      assert.ok(c.isGameOver(),'Uncovered '+op.id+' '+leaf);
      terminal++;
    }
  }
  assert.ok(op.lines.length+chapter.lines.length>=5,op.id);
  assert.equal(new Set(deep).size,deep.length);
  assert.equal(new Set(chapter.lines.map(l=>l.name)).size,deep.length);
  assert.equal(new Set(chapter.lines.map(l=>l.id)).size,deep.length);
  const lengths=[],counts=[];
  for(const line of units(chapter)){
    const path=line.moves.map(m=>m[0]).join(' ');
    assert.ok(published.has(path));
    all.add(path);
    assert.ok(!/[א-ת]/.test(line.name));
    const steps=decisions(Chess,chapter,line),first=focusStart(line),n=steps.length;
    assert.ok(first<n&&steps[first].color===line.studyColor,path);
    const idea=depthIdea(Chess,steps[first]);
    assert.ok(idea.length<90&&!idea.includes('undefined'),idea);
    ideas.add(idea);
    colors.add(line.studyColor);
    if(line.moves.length<Math.max(20,line.studyStart+6)){
      const full=new Chess();
      for(const [san] of line.moves)full.move(san);
      assert.ok(full.isGameOver(),path);
    }
    const moves=line.moves.map(m=>m[0]);
    for(let i=Math.max(8,line.studyStart+1);i<=moves.length;i++){
      assert.notEqual(moves.slice(i-8,i-4).join(' '),moves.slice(i-4,i).join(' '),path);
    }
    let run=initial(first);
    const next=()=>run=advance(run,n,first);
    while(run.phase==='learn')next();
    assert.equal(run.phase,'ready');
    next();
    assert.equal(run.index,first);
    run=help(run);
    assert.deepEqual(restore(JSON.stringify(run),n),run);
    while(run.phase==='practice')next();
    assert.equal(run.phase,'hard');
    assert.equal(run.index,first);
    next();
    assert.equal(run.phase,'recall');
    assert.equal(run.index,0);
    run=help(run,'a2a3');
    while(run.phase==='recall')next();
    assert.equal(run.phase,'hard');
    assert.equal(run.index,0);
    next();
    while(run.phase==='recall')next();
    assert.equal(run.phase,'done');
    lengths.push(line.moves.length);
    counts.push(n-first);
    exercises++;
    plies+=line.moves.length;
  }
  report.push('|'+[op.name,op.lines.length,deep.length,range(lengths),range(counts)].join('|')+'|');
}
assert.equal(colors.size,2);
assert.deepEqual(all,published);
report.push('',all.size+' רצפים ייחודיים, '+exercises+' שיוכים למשפחות, '+plies+' חצאי מסעים שנבדקו בשחזור מלא. '+terminal+' קווי מקור מסתיימים במשחק גמור ולכן אינם מוארכים.');
if(process.argv.includes('--report'))writeFileSync('docs/features/OpeningDepthCoverage.md',report.join('\n')+'\n');
console.log('PASS',JSON.stringify({families:chapters.length,unique:all.size,exercises,plies,short,terminal,ideas:ideas.size}));
