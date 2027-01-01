import {chapters,chooseCard,shortestMove,solveStep,startFen,tableHash} from './mate-path.js';
import {PuzzleBoard} from './puzzle/board-view.js';
import {MoveEntry,decisionHints} from './decision.js';
import {useLessonAudio} from './lesson-audio.js';
import {Owl} from './owl.js';

const {createElement:h,useEffect,useState,useMemo}=React;
const Chess=(window as any).ChessLib.Chess;
const fresh=()=>({moves:[] as string[],hint:0,helped:0,retries:0});
function read(key:string){
  try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}
}
function write(key:string,state){
  try{localStorage.setItem(key,JSON.stringify(state));return true;}catch{return false;}
}
async function load(piece:string,signal:AbortSignal){
  const response=await fetch('/data/mate-'+piece+'.bin',{signal});
  if(!response.ok)throw Error('table unavailable');
  const bytes=new Uint8Array(await response.arrayBuffer());
  if(bytes.length!==262144)throw Error('incomplete table');
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if(Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')!==tableHash[piece])throw Error('table mismatch');
  return bytes;
}
export function MateCourse({userId}){
  const key='veyra:mate:v1:'+(userId?'user:'+userId:'guest');
  const [chapter,select]=useState(()=>{
    const prior=read(key);
    return Number.isInteger(prior)&&chapters[prior]?prior:0;
  });
  const {piece}=chapters[chapter];
  const [trial,retry]=useState(0);
  const [loaded,setLoaded]=useState(null);
  useEffect(()=>{
    const controller=new AbortController();
    load(piece,controller.signal).then(table=>{
      if(!controller.signal.aborted)setLoaded({piece,table});
    }).catch(()=>{if(!controller.signal.aborted)setLoaded({piece});});
    return ()=>controller.abort();
  },[piece,trial]);
  useEffect(()=>{write(key,chapter);},[chapter]);
  return h('section',{className:'personal-training',dir:'rtl'},
    h('div',{className:'lesson-actions'},chapters.map((c,i)=>h('button',{key:i,
      className:chapter===i?'primary':'','aria-pressed':chapter===i,onClick:()=>select(i)},'מט ב־'+(i+1)))),
    loaded?.piece!==piece?h('p',{role:'status'},'טוען טבלת סיום…'):
    !loaded.table?h('div',{role:'alert'},'לא ניתן לאמת את טבלת הסיום. ההתקדמות הקודמת נשמרה.',
      h('button',{onClick:()=>{setLoaded(null);retry(trial+1);}},'נסה שוב')):
    h(Card,{key:chapter,chapter,table:loaded.table,storage:key+':'+chapter,next:()=>select(chapter+1)}));
}

function Card({table,chapter,storage,next}){
  const {piece,side,index,title,idea}=chapters[chapter];
  const distance=chapter+1;
  const initial=index||chooseCard(table,distance,0);
  // Only replay verified moves. Never render a FEN supplied by storage.
  function restore(){
    const prior=read(storage);
    if(prior&&Number.isInteger(prior.id)&&table[prior.id]===distance&&
      Array.isArray(prior.moves)&&prior.moves.length<=distance&&[0,1,2].includes(prior.hint)&&
      [prior.helped,prior.retries].every(n=>Number.isSafeInteger(n)&&n>=0)){
      try{
        let fen=startFen(prior.id,piece,side);
        for(const uci of prior.moves){
          const r=solveStep(Chess,fen,table,piece,uci);
          if(!['mate','progress'].includes(r.kind))throw Error('invalid step');
          fen=r.fen;
        }
        return prior;
      }catch{}
    }
    return {id:initial,...fresh()};
  }
  // Native board events are not batched by the legacy React root. Commit the
  // history and pending reply together so the defender never moves backwards.
  const [{state,result},commit]=useState(()=>({state:restore(),result:null}));
  const set=state=>commit(current=>({...current,state}));
  const show=result=>commit(current=>({...current,result}));
  const [saved,save]=useState(true);
  const audio=useLessonAudio();
  const {moves,id,hint,helped,retries}=state;
  const remaining=distance-moves.length;
  const history=useMemo(()=>{
    let fen=startFen(id,piece,side),last=null;
    const line=[];
    for(const uci of moves){
      last=solveStep(Chess,fen,table,piece,uci);
      line.push(last.move.san);
      if(last.reply)line.push(last.reply.san);
      fen=last.fen;
    }
    return {fen,last,line};
  },[id,moves]);
  const {fen,last,line}=history;
  const pending=result?.kind==='progress';
  const done=remaining===0;
  const ready=!done&&!result;
  useEffect(()=>{save(write(storage,state));},[state]);
  useEffect(()=>{
    if(!pending)return;
    const t=setTimeout(()=>{audio.cue('move');show(null);},850);
    return ()=>clearTimeout(t);
  },[result]);
  function play(uci:string,demo=false){
    if(!ready)return false;
    let r;
    try{r=solveStep(Chess,fen,table,piece,uci);}catch{return false;}
    if(r.kind==='mate'||r.kind==='progress'){
      commit({state:{...state,moves:[...moves,uci],hint:0},result:r.reply?r:null});
      audio.cue('correct');

    }else{
      show({...r,demo});
      if(!demo){
        set({...state,retries:retries+1});
        audio.cue(r.kind==='longer'?'alternative':'mistake');
      }
    }
    return true;
  }
  function restart(newCard=false){
    let dest=initial;
    if(newCard){
      const seed=Math.floor(Math.random()*table.length);
      dest=chooseCard(table,distance,seed);
      if(dest===id)dest=table.indexOf(distance,id+1);
      if(dest===-1)dest=table.indexOf(distance);
    }
    commit({state:{id:dest,...fresh()},result:null});
  }
  const best=useMemo(()=>hint&&ready?shortestMove(Chess,fen,table,piece).move:null,[fen,hint,ready]);
  const staged=best?decisionHints(Chess,fen,best.uci):[];
  const fail=result&&!pending&&result.kind!=='longer'&&!result.demo;
  const tag=done?'מט!':pending?'נכון':result?.demo?'הדגמה · פט':fail?'טעות · תיקו':result?'דרך ארוכה יותר':
    (side==='w'?'לבן':'שחור')+' לשחק · מט ב־'+remaining;
  const message=pending?result.move.san+' מקצר את הדרך למט.':result?.explanation||last?.explanation||(id===initial?idea:
    'מצא את הדרך הקצרה למט. אילו משבצות בריחה אפשר לסגור בלי לגרום לפט?');
  const actual=pending?result.after:result?.fen||fen;
  return h('div',{className:'lesson-stage'+(audio.reduced?' still':''),'data-remaining':remaining,
    'data-state':done?'done':result?.kind||'question','data-fen':actual},
    h(PuzzleBoard,{fen:actual,orientation:side,locked:!ready,animate:!audio.reduced,label:'לוח סיום',
      onMove:u=>play(u)?'correct':'illegal',
      correctSquare:pending||done?last.move.to:undefined,wrongSquare:fail?result.move.to:undefined,
      hintSquare:hint===1?best?.from:undefined,arrow:best?(hint===2?best.uci:''):result&&!pending?result.reply?.uci||result.move.uci:!pending?last?.reply?.uci:''}),
    h('aside',{className:'panel lesson-coach'},
      h('strong',null,title+' · '+(piece==='q'?'מלכה':'צריח')+' ומלך מול מלך'),
      h('progress',{max:distance,value:moves.length,'aria-label':'מסעים שהושלמו'}),
      h('div',{className:'lesson-message',role:'status'},
        h(Owl,{lang:'he',kind:fail?'mistake':pending||done?'best':'book'}),
        h('div',null,h('strong',null,tag),h('p',null,message),
          best&&h('p',{className:'lesson-clue'},staged[hint-1]),
          h('b',{dir:'ltr'},[...(pending?line.slice(0,-1):line),...(result&&!pending?[result.move.san,result.reply?.san]:[])].join(' ')))),
      done&&h('p',null,'השלמת מט ב־'+distance+'. החלטות עם רמז · '+helped+' · ניסיונות חוזרים · '+retries),
      h('div',{className:'lesson-actions'},
        ready&&h('button',{className:'primary',disabled:hint===2,onClick:()=>set({...state,hint:hint+1,helped:helped+Number(!hint)})},
          hint===2?'הרמזים הוצגו':'רמז '+(hint+1)+' מתוך 2'),
        ready&&chapter===0&&id===initial&&h('button',{onClick:()=>play('g5g6',true)},'הדגמת פט'),
        pending&&h('button',{onClick:()=>show(null)},'תגובת היריב'),
        result&&!pending&&h('button',{className:'primary',onClick:()=>show(null)},'נסה שוב'),
        done&&chapter<4&&h('button',{className:'primary',onClick:next},'לשיעור הבא'),
        h('button',{onClick:()=>restart(true)},'עמדה נוספת'),
        (moves.length>0||id!==initial)&&h('button',{onClick:()=>restart()},'חזרה לדוגמה')),
      ready&&h(MoveEntry,{onMove:play}),
      h('small',null,'טבלת סיומים של Veyra · ההגנה הארוכה ביותר · תרגול ללא דירוג'),
      !saved&&h('p',{role:'alert'},'השמירה במכשיר נכשלה. אפשר להמשיך כאן.'),audio.controls));
}
