// Local learning evidence. No PGN, player names or model requests.
// Content, attempts and the next review are separate collections in one atomic write.
import type {CourseLesson} from './bot-courses.js';
import {DNA_ANALYSIS_SCHEMA_VERSION,DNA_ENGINE_VERSION} from './chess-dna.js';
export const DAY=86400000;
const limits={versions:160,attempts:600};
export type Activity='puzzle'|'lesson';
export type Verdict='correct'|'alternative'|'mistake';
type Version={id:number;kind:Activity;topic:string;content:string};
type Attempt={at:number;id:number;step:number;ms:number;hint:number;kind:Verdict;first:boolean};
type Reminder={id:number;due:number;interval:number;last:number};
type Book={serial:number;versions:Version[];attempts:Attempt[];reminders:Reminder[]};
export type Task={kind:Activity;topic:string;content:string};
type StoragePort=Pick<Storage,'getItem'|'setItem'>;
const fresh=():Book=>({serial:0,versions:[],attempts:[],reminders:[]});
const validInt=(x:number)=>Number.isSafeInteger(x)&&x>=0;
function task(kind:Activity,topic:string,parts:unknown[]):Task{
  return {kind,topic,content:JSON.stringify([1,DNA_ENGINE_VERSION,DNA_ANALYSIS_SCHEMA_VERSION,...parts])};
}
export function lessonTask(course:string,l:CourseLesson){
  return task('lesson',course,[l.inspectFen,l.sparringFen,l.sparringGoalKind,l.sparringMovesTarget,
    l.drills.map(d=>[d.fen,d.originalUci,d.acceptedUci,d.botReplyUci])]);
}
export function puzzleTask(p:{motif:string;fen:string;solution:string[];accepted:string[]}){
  return task('puzzle',p.motif,[p.fen,p.solution,p.accepted]);
}
export function readBook(store:StoragePort,owner:string):Book{
  if(!store||!owner)throw Error('no local owner');
  const raw=store.getItem('veyra:learning:1:'+owner);
  if(raw===null)return fresh();
  const b:Book=JSON.parse(raw);
  if(!b||!validInt(b.serial)||!Array.isArray(b.versions)||b.versions.length>limits.versions||
     !Array.isArray(b.attempts)||b.attempts.length>limits.attempts||!Array.isArray(b.reminders)||
     b.reminders.length>b.versions.length)throw Error('bad journal');
  const ids=new Set<number>();
  for(const v of b.versions){
    if(!validInt(v.id)||!v.id||v.id>b.serial||ids.has(v.id)||!['puzzle','lesson'].includes(v.kind)||
      typeof v.topic!=='string'||typeof v.content!=='string')throw Error('bad version');
    ids.add(v.id);
  }
  if(b.attempts.some(a=>!ids.has(a.id)||!validInt(a.step)||!validInt(a.at)||!validInt(a.ms)||
    ![0,1,2].includes(a.hint)||typeof a.first!=='boolean'||!['correct','alternative','mistake'].includes(a.kind))||
    b.reminders.some(r=>!ids.has(r.id)||![r.due,r.last,r.interval].every(validInt)||r.interval>30||r.due>8.64e15))
    throw Error('bad event');
  return b;
}
export function currentVersion(book:Book,t:Task){
  return book.versions.find(v=>v.topic===t.topic&&v.kind===t.kind&&v.content===t.content)?.id;
}
export function reminder(book:Book,t:Task){
  const id=currentVersion(book,t);
  return book.reminders.find(r=>r.id===id);
}
export function record(store:StoragePort,owner:string,t:Task,event:Omit<Attempt,'id'>|'defer',now=Date.now()){
  const book=readBook(store,owner);
  let id=currentVersion(book,t);
  if(!id){
    id=++book.serial;
    book.versions.push({id,...t});
  }
  const old=book.reminders.find(r=>r.id===id);
  if(event==='defer'){
    if(!old)return book;
    old.due=Math.max(old.due,now+DAY);
  }else{
    if(!validInt(event.ms)||!validInt(event.at)||!validInt(event.step)||![0,1,2].includes(event.hint)||
      !['correct','alternative','mistake'].includes(event.kind)||typeof event.first!=='boolean')throw Error('invalid attempt');
    book.attempts.push({...event,id});
    // No interval growth on repeated solves within a review window.
    const needsWork=event.kind==='mistake'||event.hint>0||!event.first;
    const interval=needsWork||!old?1:now<old.due?old.interval:Math.min(30,old.interval*2+1);
    const due=!needsWork&&old&&now<old.due?old.due:now+DAY*interval;
    book.reminders=book.reminders.filter(r=>r.id!==id);
    book.reminders.push({id,interval,due,last:now});
  }
  const used=new Set(book.reminders.slice(-limits.versions).map(r=>r.id));
  book.versions=book.versions.filter(v=>used.has(v.id));
  book.attempts=book.attempts.filter(a=>used.has(a.id)).slice(-limits.attempts);
  book.reminders=book.reminders.filter(r=>used.has(r.id));
  store.setItem('veyra:learning:1:'+owner,JSON.stringify(book));
  return book;
}
export function wilson(success:number,n:number){
  if(!Number.isInteger(n)||n<=0||!validInt(success)||success>n)return null;
  const p=success/n,z=1.96,k=z*z/n;
  const m=(p+k/2)/(1+k),w=z*Math.sqrt((p*(1-p)+k/4)/n)/(1+k);
  return [Math.max(0,Math.round((m-w)*100)),Math.min(100,Math.round((m+w)*100))];
}
// Distinct puzzles only, with assistance recorded. This is a recommendation, not Elo.
export function pacing(book:Book,topic:string){
  const ids=new Set(book.versions.filter(v=>v.kind==='puzzle'&&v.topic===topic).map(v=>v.id));
  const seen=new Set<number>();
  const rows=book.attempts.filter(a=>a.first&&ids.has(a.id)&&!seen.has(a.id)&&seen.add(a.id)).slice(-50);
  const n=rows.length;
  if(n<20)return {n,direction:0,interval:null};
  const clean=rows.filter(a=>a.kind!=='mistake'&&!a.hint).length;
  const interval=wilson(clean,n);
  const median=rows.map(a=>a.ms).sort((a,b)=>a-b)[Math.floor(n/2)];
  const help=rows.filter(a=>a.hint).length;
  const direction=interval[0]>=70&&median<45000?1:interval[1]<60||help>=n/2||median>120000?-1:0;
  return {n,direction,interval,clean,median,help};
}
export function useLearning(owner:string){
  const [book,set]=React.useState(()=>{try{return readBook(window.localStorage,owner);}catch{return fresh();}});
  const [failed,fail]=React.useState(false);
  return {book,failed,save(t:Task,event:Omit<Attempt,'id'>|'defer'){
    try{set(record(window.localStorage,owner,t,event));fail(false);}
    catch{fail(true);}
  }};
}

const topics:Record<string,string>={
  'hanging-pieces-tactics':'טקטיקה כלים תלויים לכידה התקפה הגנה מזלג נעיצה tactic fork hanging',
  'endgame-conversion':'סיומים סיום מט פט צריח מלכה הכתרה רגלים endgame mate stalemate',
  'opening-traps-control':'מלכודות פתיחה פתיחות מרכז פיתוח הצרחה opening traps',
  'clock-calm-decisions':'שעון לחץ זמן טילט קצב בליץ clock time tilt'
};
export function topicMatch(course,query:string){
  const text=[course.titleHe,course.themeHe,topics[course.id],...course.lessons.map(l=>l.titleHe+' '+l.subtitleHe)].join(' ').toLowerCase();
  const words=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return words.reduce((n,w)=>n+Number(text.includes(w)),0);
}
export function evidenceScore(opportunities:number,errors:number,losses:number[]){
  if(!opportunities||!errors)return 0;
  const severity=losses.filter(v=>Number.isFinite(v)&&v>=0).map(v=>Math.min(400,v));
  const mean=severity.length?severity.reduce((a,b)=>a+b,0)/severity.length:0;
  return (wilson(errors,opportunities)?.[0]||0)+Math.round(mean/20);
}

// Rank only ungraded practice options within the existing kit. The server's rated order is untouched.
export function practiceOptions<T extends {motif:string;fen:string;rating:number;solution:string[];accepted:string[]}>(
  kit:T[],book:Book,topic:string,now=Date.now()){
  const pace=pacing(book,topic);
  const pool=kit.filter(p=>p.motif===topic).sort((a,b)=>a.rating-b.rating);
  const center=pool[Math.floor(pool.length/2)]?.rating||0;
  const target=center+pace.direction*100;
  const options=pool.map(p=>{
    const review=reminder(book,puzzleTask(p));
    const priority=review?(review.due<=now?0:2):1;
    return {p,priority,delta:Math.abs(p.rating-target),due:review?.due};
  }).sort((a,b)=>a.priority-b.priority||a.delta-b.delta);
  return {pace,options};
}
