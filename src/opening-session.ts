import {PracticeLine} from './practice-line.js';
import {branches,guidance,NAJDORF,replay,replies,transferQuestion,transferTask,replayStep} from './opening-path.js';
import {Owl} from './owl.js';
import {CourseBoard} from './bot-courses-ui.js';
import {checkDecision,MoveEntry} from './decision.js';
import {useLessonAudio} from './lesson-audio.js';
import {lineSteps} from './coach-explain.js';

const {createElement:h,useEffect,useState,useRef,useMemo}=React;
const fresh=(ply:number)=>({ply,hint:0,helped:[],missed:[],other:[],retry:[],last:''});
function restore(key,start,steps,side){
 try{
  const saved=JSON.parse(localStorage.getItem(key)||'null');
  const valid=i=>Number.isInteger(i)&&i>=start&&i<steps.length&&steps[i].color===side;
  if(saved&&Number.isInteger(saved.ply)&&saved.ply>=start&&saved.ply<=steps.length&&
    [0,1,2,3].includes(saved.hint)&&typeof saved.last==='string'&&
    ['helped','missed','other','retry'].every(k=>Array.isArray(saved[k])&&saved[k].length<=steps.length&&saved[k].every(valid)))
    return {...saved,hint:Math.min(saved.hint,2)};
 }catch{}
 return fresh(start);
}
function add(arr,i){return [...new Set([...arr,i])];}
function label(step){return '\u2066'+step.fen.split(' ')[5]+(step.color==='w'?'.':'…')+step.san+'\u2069';}
const themes={Be3:'התקפה אנגלית',Bg5:'לחץ על הפרש',f3:'תמיכה במרכז',g4:'גמביט באגף',Rg1:'צריח באגף המלך',g3:'פיאנקטו',h3:'הכנת דחיפה',f4:'מרכז רגלים',Bc4:'לחץ על f7',Be2:'פיתוח שקט'};
function routeTitle(r,i){
 const name=r.san.join(' ').startsWith(NAJDORF+' ')?themes[r.san[10]]:r.name.split(' (line ending')[0];
 return (i+1)+' · '+(name||'המשך')+' · '+Math.ceil(r.san.length/2)+' מסעים';
}

function glyph(name){
 const d={
  back:'M4 12h15m-6-6 6 6-6 6',
  turn:'M5 9l7 7 7-7',
  fork:'M6 7v10m0-3c0-5 12-1 12-7M3 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M3 19a3 3 0 1 0 6 0 3 3 0 1 0-6 0',
  pawn:'M6 19v-1c0-2 3-3 3-7H8V9h1a4 4 0 1 1 6 0h1v2h-1c0 4 3 5 3 7v1zM5 22h14',
  hint:'M9 18h6m-5 3h4M9 15c0-3-4-3-4-7a7 7 0 0 1 14 0c0 4-4 4-4 7z',
  play:'M7 4l12 8-12 8z',
  check:'M4 12l5 5L20 6',
 };
 return h('svg',{width:20,height:20,viewBox:'0 0 24 24',fill:name==='pawn'?'currentColor':'none',stroke:'currentColor',
   strokeWidth:1.8,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:d[name]}));
}

function LessonToolbar({exit,title,routes,index,pick,color,setSide,whiteOnly}){
 const [open,expand]=useState(false);
 const trigger=useRef(null),list=useRef(null);
 function close(){expand(false);trigger.current?.focus();}
 React.useLayoutEffect(()=>{
   if(!open)return;
   list.current?.querySelector('[aria-current]')?.focus();
   function outside(e){if(!list.current?.contains(e.target)&&!trigger.current?.contains(e.target))expand(false);}
   document.addEventListener('pointerdown',outside);
   return ()=>document.removeEventListener('pointerdown',outside);
 },[open]);
 function keys(e){
   if(e.key==='Escape'){e.preventDefault();close();return;}
   const buttons=Array.from<HTMLButtonElement>(list.current.querySelectorAll('button'));
   const i=buttons.indexOf(e.target);
   const next={ArrowDown:(i+1)%buttons.length,ArrowUp:(i+buttons.length-1)%buttons.length,Home:0,End:buttons.length-1}[e.key];
   if(next!==undefined){e.preventDefault();buttons[next].focus();}
 }
 return h('header',{className:'lesson-bar'},
   h('button',{className:'lesson-exit',onClick:exit,'aria-label':'חזרה לפתיחות'},glyph('back'),'פתיחות'),
   h('strong',{className:'lesson-title'},title),
   h('div',{className:'route-menu',onBlur:e=>{if(!e.currentTarget.contains(e.relatedTarget))expand(false);}},
     h('button',{className:'route-trigger',ref:trigger,'aria-expanded':open,'aria-controls':'route-list',
       'aria-label':'בחירת מסלול תרגול',onClick:()=>expand(!open)},
       glyph('fork'),h('span',null,routeTitle(routes[index],index).replace(/ · [0-9]+ מסעים$/,'')),glyph('turn')),
     open&&h('div',{id:'route-list',role:'group','aria-label':'מסלולי תרגול',ref:list,onKeyDown:keys},
       routes.map((r,i)=>h('button',{key:i,'data-route':i,'aria-current':index===i?'step':undefined,
         onClick:()=>{close();pick(i);}},routeTitle(r,i),index===i&&glyph('check'))))),
   h('div',{className:'side-picker',role:'group','aria-label':'צבע במשחק'},
     (whiteOnly?['w']:['w','b']).map(c=>h('button',{key:c,'data-side':c,'aria-pressed':c===color,
       onClick:()=>setSide(c)},glyph('pawn'),c==='w'?'לבן':'שחור'))));
}

export function OpeningSession(props){
 const [practice,set]=useState(null);
 useEffect(()=>{
   let active=true;
   import('./opening-practice-data.js').then(data=>{if(active)set(data.practiceLines);})
     .catch(()=>{if(active)set({});});
   return ()=>{active=false;};
 },[]);
 if(!practice)return h('div',{role:'status'},'מכין את מסלולי הפתיחה…',h('button',{onClick:props.exit},'חזרה'));
 return h(LoadedOpening,{...props,practice});
}

function LoadedOpening({op,line,owner,Chess,analyze,exit,practice}){
 const routes=useMemo(()=>branches(op,line,practice),[op,line,practice]);
 const address='veyra.path.1.'+JSON.stringify([owner,op.id,line.id]);
 const [selection,choose]=useState(()=>{
   try{
    const saved=JSON.parse(localStorage.getItem(address)||'null');
    if(saved&&routes[saved.index]?.san.join(' ')===saved.san&&['w','b'].includes(saved.side))return saved;
   }catch{}
   return {index:0,side:op.color,full:false};
 });
 const {side,index,full}=selection;
 const route=routes[index];
 const steps=useMemo(()=>{try{return replay(Chess,route.san);}catch{return [];}},[route]);
 const naj=route.san.join(' ').startsWith(NAJDORF+' ');
 const jump=route.engineStart&&route.san.length-route.engineStart>=2?route.engineStart:0;
 const start=naj?(full?0:10):(full?jump:0);
 const color=steps.length===1?'w':side;
 const storage=address+JSON.stringify([route.san,start,color]);
 const [sample,setSample]=useState(null);
 useEffect(()=>{
   const abort=new AbortController();
   fetch('/data/championship-replies.json',{signal:abort.signal}).then(r=>r.json()).then(setSample).catch(()=>{});
   return ()=>abort.abort();
 },[]);
 useEffect(()=>{
   window.scrollTo(0,0);
   try{localStorage.setItem(address,JSON.stringify({...selection,san:route.san.join(' ')}));}catch{}
 },[selection]);
 if(!steps.length)return h('div',{role:'alert'},'המסלול לא עבר בדיקת חוקיות.',h('button',{onClick:exit},'חזרה'));
 const pick=i=>choose({...selection,index:i,full:false});
 const title=naj?'סיציליאנית · ניידורף':op.name;
 return h('main',{className:'opening-studio',dir:'rtl'},
  h(LessonToolbar,{exit,title,routes,index,pick,color,whiteOnly:steps.length===1,setSide:c=>choose({...selection,side:c})}),
  !Object.keys(practice).length&&h('div',{role:'alert'},'ההמשכים מהמנוע לא נטענו. אפשר לתרגל את קווי המקור.'),
  h(PathBoard,{key:storage,storage,steps,start,jump,Chess,analyze,side:color,naj,sample,index,routes,pick,
    toggle:()=>choose({...selection,full:!full})}));
}

function PathBoard({storage,steps,start,jump,Chess,analyze,side,naj,sample,index,routes,pick,toggle}){
 const [state,setState]=useState(()=>restore(storage,start,steps,side));
 const [feedback,setFeedback]=useState(null);
 const [saved,save]=useState(true);
 const [show,setShow]=useState(false);
 const [auto,setAuto]=useState(true);
 const [arrow,setArrow]=useState(false);
 const [play,setPlay]=useState(false);
 const pending=useRef(0);
 const audio=useLessonAudio();
 const {ply,hint,missed,helped,retry,other}=state;
 const move=steps[ply], mine=move?.color===side, done=!move;
 const fen=move?.fen||steps.at(-1).after;
 const guide=useMemo(()=>move&&guidance(Chess,move,naj,ply),[ply]);
 const history=useMemo(()=>sample&&replies(Chess,fen,sample),[fen,sample]);
 const decisions=steps.map((s,i)=>i>=start&&s.color===side?i:-1).filter(i=>i>=0);
 const complete=decisions.filter(i=>i<ply).length;
 const correct=feedback?.kind==='correct', busy=feedback?.kind==='checking';
 const ready=mine&&!feedback;
 const [challenge,openChallenge]=useState(false);
 const task=useMemo(()=>done?transferTask(Chess,steps):null,[done,steps]);
 const engineStart=routes[index].engineStart;
 const source=engineStart!==undefined&&ply>=engineStart?'המשך מנוע':routes[index].source==='veyra'?'קו Veyra':'ספר הפתיחות';
 const go=(n,last='')=>{
   pending.current++;
   setFeedback(null);setShow(false);setArrow(false);
   setState(s=>({...s,ply:n,hint:0,last}));
 };
 useEffect(()=>()=>{pending.current++;},[]);
 useEffect(()=>{try{localStorage.setItem(storage,JSON.stringify(state));}catch{save(false);}},[state]);
 function next(){
   if(retry.length){
     const rest=retry.slice(1);
     setState(s=>({...s,retry:rest}));
     go(rest[0]??steps.length);
   }else go(ply+1,(mine?'בקורס · ':'היריב שיחק ')+label(move)+' · '+guide.reason);
 }
 useEffect(()=>{
   if(done||(!correct&&mine)||!auto)return;
   const timer=setTimeout(()=>{if(!mine)audio.cue(move.captured?'capture':'move');next();},mine?1700:850);
   return ()=>clearTimeout(timer);
 },[ply,correct,auto]);
 function submit(uci){
   if(!ready)return false;
   const played=lineSteps(Chess,fen,[uci])[0];
   if(!played)return false;
   setArrow(false);
   if(move.uci===uci){
     audio.cue('correct');
     setFeedback({kind:'correct',move:played,text:guide.reason});
     return true;
   }
   const id=++pending.current;
   setFeedback({kind:'checking',move:played});
   checkDecision(Chess,analyze,fen,uci,move.uci).then(r=>{
     if(id!==pending.current)return;
     audio.cue(r.kind);
     setFeedback(r);
     if(r.kind==='mistake'||r.kind==='alternative'){
       const field=r.kind==='mistake'?'missed':'other';
       setState(s=>({...s,[field]:add(s[field],ply)}));
     }
   }).catch(()=>{if(id===pending.current)setFeedback({kind:'unavailable',move:played,text:'בדיקת המנוע לא הושלמה. הניסיון לא דורג.'});});
   return true;
 }
 const branch=feedback&&!correct?routes.findIndex(r=>r.san[ply]===feedback.move.san&&r.san.slice(0,ply).join(' ')===routes[index].san.slice(0,ply).join(' ')):-1;
 const shown=show?feedback.fen:feedback?.move.fenAfter||fen;
 const demo=show?feedback.reply:feedback?.move||steps[ply-1];
 const point=ready&&(hint===2||arrow);
 const arrows=point?[{from:move.from,to:move.to,who:'me'}]:ready&&hint===1?[]:demo?[{from:demo.from,to:demo.to,who:demo.color===side?'me':'opp',faded:true,mistake:!show&&feedback?.kind==='mistake'}]:[];
 const button=(text,fn,primary=false)=>h('button',{className:primary?'primary':'',onClick:fn},text.startsWith('רמז ')?glyph('hint'):text==='הדגמה'?glyph('play'):null,text);
 const revisit=Array.from(new Set([...missed,...helped]));
 const status={correct:'✓ מצאת את מסע הקו',checking:'המנוע בודק…',alternative:'חלופה טובה לפי החיפוש',mistake:'טעות לפי החיפוש',uncertain:'אין הכרעה ברורה',unavailable:'אין תוצאה'};
 const retrain=()=>{
   const queue=revisit.sort((a:any,b:any)=>a-b);
   setState(s=>({...s,retry:queue}));
   go(queue[0]);
 };
 if(challenge)return h(TransferBoard,{task,Chess,fen,back:()=>openChallenge(false)});
 if(play)return h(PracticeLine,{Chess,analyze,fen:feedback?.fen||fen,side,label:'חזרה לשיעור',back:()=>setPlay(false)});
 const restart=()=>{go(start);setState(fresh(start));};
 return h('div',{className:'lesson-stage'+(audio.reduced?' still':''),'data-ply':ply,'data-state':feedback?.kind||(done?'done':mine?'question':'reply')},
   h('section',{className:'lesson-position','data-fen':shown},
    h(CourseBoard,{showCoordinates:true,fen:shown,correctSquare:correct?move.to:undefined,
      wrongSquare:feedback?.kind==='mistake'?feedback.move.to:undefined,
      hintSquare:ready&&hint===1&&!point?move.from:undefined,orientation:side==='w'?'white':'black',arrows,interactive:ready,
      onUserMove:(a,b)=>{submit(a+b+(new Chess(fen).get(a)?.type==='p'&&/[18]$/.test(b)?'q':''));return false;}})),
   h('section',{className:'panel lesson-coach'},
    h('div',{className:'lesson-progress'},
      h('strong',null,retry.length?'חזרה · נותרו '+retry.length:'מסלול '+(index+1)+' מתוך '+routes.length+' · '+source),
      h('span',null,done?'סיום':'החלטה '+Math.min(complete+1,decisions.length)+' מתוך '+decisions.length)),
    h('progress',{max:decisions.length,value:complete+(correct?1:0),'aria-label':'החלטות שהושלמו'}),
    h('div',{className:'lesson-message','aria-live':'polite'},
      h(Owl,{kind:correct||done?'best':feedback?.kind||'book',loading:busy,lang:'he'}),
      h('div',null,
       h('strong',null,done?'השלמת את המסלול':feedback?status[feedback.kind]+' · '+feedback.move.san:
         mine?(side==='w'?'לבן לשחק':'שחור לשחק'):'תור היריב'),
       done?h('div',null,h('p',null,state.last||'חזרת לעמדות שבחרת.'),
         h('p',{'data-transfer':true},transferQuestion(routes[index].san)||task.question)):feedback?h('div',null,
         h('p',null,feedback.text),feedback.reply&&h('b',{dir:'ltr'},feedback.line)):
       h('div',null,state.last&&h('p',{className:'muted'},state.last),
         mine&&h('p',null,guide.question),
         ready&&hint>0&&h('p',{className:'lesson-clue'},guide.hints[hint-1])))),
    h('div',{className:'lesson-actions'},
     ready&&button(hint===2?'הסתרת רמז':'רמז '+(hint+1)+' מתוך 2',()=>{setArrow(false);setState(s=>({...s,hint:(hint+1)%3,helped:add(helped,ply)}));},true),
     ready&&button(arrow?'הסתרת חץ':'הדגמה',()=>{setArrow(!arrow);setState(s=>({...s,helped:add(helped,ply)}));}),
     !done&&(correct||!mine)&&button('המשך',next,true),
     feedback&&!busy&&!correct&&button('נסה שוב',()=>go(ply),true),
     feedback?.reply&&button(show?'חזרה למסע':'הראה תגובה',()=>setShow(!show)),
     feedback?.kind==='alternative'&&button('חקירת החלופה מול המנוע',()=>setPlay(true)),
     branch>=0&&button('למסלול '+(branch+1),()=>pick(branch)),
     done&&index+1<routes.length&&button('למסלול הבא',()=>pick(index+1),true),
     done&&revisit.length>0&&button('חזרה על '+revisit.length+' עמדות',retrain),
     done&&!task.terminal&&button('אתגר יישום על הלוח',()=>openChallenge(true),true),
     done&&!task.terminal&&button('משחקון מול המנוע',()=>setPlay(true)),done&&button('תרגול חוזר',restart)),
    h('div',{className:'lesson-counts'},
      h('span',null,'ללא עזרה ',decisions.filter(i=>i<ply&&![...missed,...helped,...other].includes(i)).length),
      h('span',null,'עם עזרה ',helped.length),h('span',null,'טעויות ',missed.length),h('span',null,'חלופות ',other.length)),
    h('div',{className:'lesson-options'},
     ready&&h(MoveEntry,{onMove:submit}),
     h('details',null,h('summary',null,'מה שיחקו באליפויות העולם?'),
       history?h('div',null,h('p',null,history.total>=20&&history.moves[0][1]!==history.moves[1]?.[1]?'הנפוץ במדגם · '+history.moves[0][0]+' · ':'','לפי '+history.total+' משחקים שבהם הופיעה העמדה מתוך 949 במאגר 1886–2008. '+(history.total<20?'מדגם קטן. ':'')+'שכיחות אינה המלצת מנוע.'),
        h('div',{className:'lesson-counts',dir:'ltr'},history.moves.map(([m,n])=>h('b',{key:m},m+' · '+n+'/'+history.total)))):
        h('p',null,'אין נתונים זמינים מחמישה משחקים לפחות בעמדה זו.'),
       h('a',{href:'/credits.html',target:'_blank',rel:'noopener'},'מקורות וקרדיטים')),
     h('details',null,h('summary',null,'מסעים ואפשרויות'),
      h('p',null,routes[index].source==='veyra'?'מסלול המשך של Veyra':'ספר הפתיחות של Veyra',' · תרגול מקומי ללא דירוג'),
      engineStart!==undefined&&h('p',null,'אחרי '+label(steps[engineStart-1])+' מתחיל המשך תרגול שחושב במנוע Veyra בחיפוש מוגבל. ייתכנו המשכים טובים נוספים.'),
      h('p',{dir:'ltr'},steps.slice(0,ply+(correct?1:0)).map(label).join(' ')),
      h('label',null,h('input',{type:'checkbox',checked:auto,onChange:e=>setAuto(e.target.checked)}),'התקדמות אוטומטית'),
      !naj&&jump>0&&button(start?'מהמסע הראשון':'ישירות להמשך המנוע',toggle),
      naj&&button(start?'מהמסע הראשון':'מעמדת ניידורף',toggle),
      button('איפוס מסלול',restart),audio.controls),
     !saved&&h('small',{role:'alert'},'שמירה מקומית נכשלה. ההתקדמות זמינה במסך הזה בלבד.'))));
}


// An exercise about the actual position. Meeting a geometric goal does not imply a best move.
function TransferBoard({task,Chess,fen,back}){
 const [answer,setAnswer]=useState(null);
 const [hint,setHint]=useState(0);
 const audio=useLessonAudio();
 const side=new Chess(fen).turn();
 const target=task.sample;
 const guide=guidance(Chess,target,false,0);
 const ok=answer&&task.accepted.includes(answer.uci);
 function submit(uci){
   if(answer)return false;
   const played=lineSteps(Chess,fen,[uci])[0];
   if(!played)return false;
   const result=replayStep(new Chess(fen),played.san);
   setAnswer(result);
   audio.cue(task.accepted.includes(uci)?'correct':'mistake');
   return true;
 }
 return h('div',{className:'lesson-stage'+(audio.reduced?' still':''),'data-state':'transfer'},
   h('section',{className:'lesson-position','data-fen':answer?.after||fen},
    h(CourseBoard,{showCoordinates:true,fen:answer?.after||fen,orientation:side==='w'?'white':'black',
     correctSquare:ok?answer.to:undefined,wrongSquare:answer&&!ok?answer.to:undefined,
     hintSquare:!answer&&hint===1?target.from:undefined,
     arrows:!answer&&hint===2?[{from:target.from,to:target.to,who:'me'}]:[],interactive:!answer,
     onUserMove:(a,b)=>{submit(a+b+(new Chess(fen).get(a)?.type==='p'&&/[18]$/.test(b)?'q':''));return false;}})),
   h('section',{className:'panel lesson-coach'},
    h('strong',null,'יישום · '+task.question),
    h('div',{className:'lesson-message','aria-live':'polite'},
      h(Owl,{kind:answer?(ok?'best':'mistake'):'book',lang:'he'}),
      h('div',null,answer?h('div',null,h('strong',null,ok?'✓ היעד הושג':'× מסע חוקי שלא משיג את היעד'),
         h('p',null,guidance(Chess,answer,false,0).reason)):
         hint?guide.hints[hint-1]:'כל מסע חוקי שמשיג את היעד מתקבל. התרגיל בודק זיהוי אפשרות על הלוח ולא את איכות המסע.')),
    h('div',{className:'lesson-actions'},
      answer?h('button',{onClick:()=>{setAnswer(null);setHint(0);}},ok?'דרך נוספת':'נסה שוב'):
        h('button',{onClick:()=>setHint((hint+1)%3)},hint===2?'הסתרת רמז':'רמז '+(hint+1)+' מתוך 2'),
      h('button',{className:ok?'primary':'',onClick:back},'חזרה לסיכום')),
    !answer&&h(MoveEntry,{onMove:submit})));
}
