import {lineSteps} from './coach-explain.js';
import {checkDecision,decisionHints,MoveEntry} from './decision.js';
import {PuzzleBoard} from './puzzle/board-view.js';
import {useLessonAudio} from './lesson-audio.js';
import {Owl} from './owl.js';

// The probe is a legal input for the existing analysis protocol. Never use its
// score as a recommendation. Accept only a legal root move for the current FEN.
export async function engineMove(Chess,analyze,fen:string){
  const c=new Chess(fen);
  if(c.isDraw()||c.isCheckmate())return null;
  const probe=c.moves({verbose:true})[0];
  c.move(probe);
  const result=await analyze(fen,c.fen(),probe);
  const best=lineSteps(Chess,fen,[result?.bestUci])[0];
  if(!best||!Number.isFinite(result.bestScore))throw Error('unverified engine move');
  return best;
}

export function PracticeLine({fen,side,analyze,Chess,back,label,free=false,goal=3,onAttempt=undefined}){
  const {createElement:h,useEffect,useState,useRef}=React;
  const audio=useLessonAudio();
  const [steps,setSteps]=useState([]);
  const [hint,setHint]=useState(0);
  const [best,setBest]=useState(null);
  const [result,setResult]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const [retry,setRetry]=useState(0);
  const [pending,setPending]=useState(false);
  const epoch=useRef(0),start=useRef(Date.now()),first=useRef(true);
  const count=steps.filter(s=>s.color===side).length;
  const position=new Chess(fen);
  for(const step of steps)position.move({from:step.from,to:step.to,promotion:step.uci[4]});
  const current=position.fen();
  const done=position.isCheckmate()||position.isDraw()||(!free&&count>=goal);
  const mine=position.turn()===side;
  const ready=!done&&(free||mine)&&!busy&&!result;
  const pass=result?.kind==='alternative'||result?.kind==='correct';
  const wrong=result?.kind==='mistake';
  const last=steps.at(-1);
  function advance(moves){
    epoch.current++;
    setSteps(moves);setResult(null);setPending(false);setError(false);setBusy(false);
    setHint(0);setBest(null);start.current=Date.now();first.current=true;
  }
  useEffect(()=>()=>{epoch.current++;},[]);
  useEffect(()=>{
    if(done||free||mine)return;
    const id=++epoch.current;
    setBusy(true);setError(false);
    engineMove(Chess,analyze,current).then(m=>{
      if(id===epoch.current&&m)advance([...steps,m]);
    }).catch(()=>{if(id===epoch.current){setBusy(false);setError(true);}});
  },[current,retry]);
  useEffect(()=>{
    if(!pending)return;
    const timer=setTimeout(()=>{
      if(pass){audio.cue('move');advance([...steps,result.move,result.reply]);}
      else setPending(false);
    },950);
    return ()=>clearTimeout(timer);
  },[pending,result]);
  async function clue(){
    if(!ready||hint>=2)return;
    if(best){setHint(2);return;}
    const id=++epoch.current;
    setBusy(true);setError(false);
    try{
      const answer=await engineMove(Chess,analyze,current);
      if(id===epoch.current&&answer){setBest(answer);setHint(1);}
    }catch{if(id===epoch.current)setError(true);}
    finally{if(id===epoch.current)setBusy(false);}
  }
  function play(uci:string){
    if(!ready)return false;
    const [move]=lineSteps(Chess,current,[uci]);
    if(!move)return false;
    if(free){advance([...steps,move]);return true;}
    const id=++epoch.current,at=Date.now();
    setBusy(true);setError(false);
    checkDecision(Chess,analyze,current,uci,best?.uci||'').then(d=>{
      if(id!==epoch.current)return;
      setResult(d);setPending(Boolean(d.reply));setBusy(false);
      if(d.kind!=='uncertain'){
        const kind=d.kind==='mistake'?'mistake':'correct';
        audio.cue(kind);
        onAttempt?.({kind,step:count,at,ms:Math.max(0,at-start.current),hint,first:first.current});
        first.current=false;
      }
    }).catch(()=>{if(id===epoch.current){setError(true);setBusy(false);}});
    return true;
  }
  const step=result?(pending?result.move:result.reply||result.move):last;
  const shown=step?.fenAfter||current;
  const title=done?position.isCheckmate()?'מט':position.isDraw()?'תיקו':'סיום המשחקון':
    busy?'המנוע בודק…':wrong?'טעות לפי החיפוש':pass?'נכון':result?'אין הכרעה ברורה':
    position.turn()==='w'?'לבן לשחק':'שחור לשחק';
  return h('div',{className:'personal-training'},
    h('div',{className:'lesson-stage'+(audio.reduced?' still':''),'data-state':'application','data-practice-count':count,'data-position':shown},
      h(PuzzleBoard,{fen:shown,orientation:side,locked:!ready,animate:!audio.reduced,label:'לוח המשך',
        correctSquare:pass&&(pending||!result.reply)?result.move.to:undefined,
        wrongSquare:wrong?result.move.to:undefined,
        hintSquare:ready&&hint===1?best.from:undefined,
        arrow:ready&&hint?hint===2?best.uci:undefined:step?.uci,
        onMove:u=>play(u)&&free?'correct':'illegal'}),
      h('aside',{className:'panel lesson-coach'},
        h('strong',null,free?'ניתוח חופשי · שני הצדדים':'יישום מול המנוע · '+count+' מתוך '+goal+' · ללא דירוג'),
        h('div',{className:'lesson-message',role:'status'},h(Owl,{lang:'he',kind:pass?'best':wrong?'mistake':'book',loading:busy}),
          h('div',null,h('strong',null,title),
            h('p',null,error?'בדיקת המנוע לא הושלמה. העמדה נשמרה.':result?result.text:
              done?'אפשר לשחזר את ההמשך או לחזור לעמדת הלימוד.':free?'אפשר לשחק לשני הצדדים ולחזור מסע אחד בכל פעם.':
              (last?'היריב שיחק '+last.san+'. ':'')+'איזה מסע שומר על הערכת העמדה?'),
            ready&&best&&hint>0&&h('p',{className:'lesson-clue'},decisionHints(Chess,current,best.uci)[hint-1]))),
        h('p',{dir:'ltr'},[...steps.map(m=>m.san),...(result?[result.move.san,...(!pending&&result.reply?[result.reply.san]:[])]:[])].join(' ')),
        h('div',{className:'lesson-actions'},
          ready&&h('button',{disabled:hint===2,onClick:clue},hint===2?'הרמזים הוצגו':'רמז '+(hint+1)+' מתוך 2'),
          result&&!pending&&h('button',{className:'primary',onClick:()=>pass?advance([...steps,result.move]):setResult(null)},pass?'המשך':'נסה שוב'),
          !free&&!mine&&error&&h('button',{onClick:()=>setRetry(retry+1)},'ניסיון חוזר'),
          free&&steps.length>0&&h('button',{onClick:()=>advance(steps.slice(0,-1))},'מסע אחורה'),
          steps.length>0&&h('button',{onClick:()=>advance([])},'מההתחלה'),
          h('button',{onClick:back},label)),
        ready&&h(MoveEntry,{onMove:play}),audio.controls)));
}
