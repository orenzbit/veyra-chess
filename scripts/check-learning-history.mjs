import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DAY,record,readBook,lessonTask,puzzleTask,reminder,pacing,topicMatch,wilson,evidenceScore} from '../dist/src/learning-history.js';
const storage=()=>{const m=new Map();return {setItem:(k,v)=>m.set(k,v),getItem:k=>m.get(k)??null}};
const goal=i=>puzzleTask({motif:'fork',fen:'position'+i,solution:['b1c3'],accepted:[]});
const attempt=(at,hint=0,ms=5000)=>({at,ms,hint,kind:'correct',first:true,step:0});
test('spaced reviews respect time, retries and version isolation',()=>{
 const store=storage(),a=goal(1);
 const run=(now,event=attempt(now))=>reminder(record(store,'one',a,event,now),a);
 assert.equal(run(1).due,1+DAY);
 assert.equal(run(5).due,1+DAY);
 assert.equal(run(DAY+1).interval,3);
 assert.equal(run(2*DAY,attempt(2*DAY,1)).interval,1);
 assert.equal(run(3*DAY,'defer').due,4*DAY);
 assert.equal(run(4*DAY,{...attempt(4*DAY),first:false}).interval,1);
 assert.equal(readBook(store,'two').attempts.length,0);
 assert.equal(reminder(readBook(store,'one'),goal(2)),undefined);
 const l={inspectFen:'origin',drills:[{fen:'A',acceptedUci:['b1c3']}]};
 const version=lessonTask('c',l);
 const b=record(store,'one',version,attempt(10));
 l.drills[0].acceptedUci=['e2e4'];
 assert.equal(reminder(b,lessonTask('c',l)),undefined);
 assert.ok(!JSON.stringify(b.attempts).includes('b1c3'));
});
test('corrupt or unwritable store never clobbers previous history',()=>{
 const s=storage();
 s.setItem('veyra:learning:1:a','{}');
 assert.throws(()=>record(s,'a',goal(1),attempt(1)));
 assert.equal(s.getItem('veyra:learning:1:a'),'{}');
 record(s,'b',goal(2),attempt(1));
 assert.throws(()=>record({...s,setItem(){throw Error('quota')}},'b',goal(3),attempt(2)));
 assert.equal(readBook(s,'b').versions.length,1);
});
test('pacing requires 20 different puzzles and accounts for hints, time, theme and success',()=>{
 for(const [hint,ms,kind,expected] of [[0,2000,'correct',1],[2,2000,'correct',-1],[0,130000,'correct',-1],[0,3000,'mistake',-1]]){
  const s=storage();
  for(let i=0;i<40;i++)record(s,'x',goal(i%19),{...attempt(i,hint,ms),kind});
  assert.equal(pacing(readBook(s,'x'),'fork').direction,0);
  const b=record(s,'x',goal(19),{...attempt(50,hint,ms),kind});
  assert.equal(pacing(b,'fork').direction,expected);
  assert.equal(pacing(b,'other').n,0);
 }
});
test('bounded history, sample uncertainty and priority by severity',()=>{
 const s=storage();
 for(let i=0;i<165;i++)record(s,'x',goal(i),attempt(i));
 assert.equal(readBook(s,'x').versions.length,160);
 assert.deepEqual(wilson(3,8),[14,69]);
 assert.equal(wilson(2,1),null);
 assert.ok(evidenceScore(20,6,[380])>evidenceScore(20,6,[40]));
 assert.ok(topicMatch({id:'endgame-conversion',lessons:[]},'סיומים צריח')===2);
});
