import {legalTargetsFor} from './legal-targets.js';
import {choosePersonal,recordPersonal,validateCard,summary,type PersonalCard,type PersonalHistory} from './personal-vision.js';
import { snapshot, choose, record, type Reviews } from './vision-session.js';
import { Owl } from './owl.js';
import { calculationPositions as originalPositions, squares, round, answer, passed, pieces, differences, phase, fullMemoryDeck as memoryDeck, memoryTiming, ideas as originalIdeas, replay, firstMiss, type Board } from './vision-training.js';
import { toggleLang } from './i18n.js';
import { extraIdeas,ideaConceptNames } from './vision-ideas.js';
import { evaluateCalculation,type CalculationResult } from './vision-calculation.js';
const ideas=[...originalIdeas,...extraIdeas];
const calculationPositions=Array.from(new Set([...originalPositions,...extraIdeas.map(x=>x.fen)]));
const h = React.createElement;
const Chess = (window as any).ChessLib.Chess;

const css = `
.vsn{max-width:1080px;margin:auto;padding:clamp(10px,2vw,26px);color:inherit}
.vsn .vr>button{font:inherit;font-weight:600;font-size:.91rem;line-height:1.25;padding:.6rem .9rem;border-radius:12px;border:1px solid #6482a550;background:#162e30;color:#f0f7ff;cursor:pointer}
.vsn .vr>button:disabled{background:#18202a;color:#aebbcf;opacity:.82;cursor:default}
.vsn .vr>button:enabled:hover{background:#26514b}
.vsn .vr>button:focus-visible{outline:3px solid #70acff}
.vsn .vboard .axis{position:absolute;pointer-events:none;font:bold clamp(10px,1.5vw,14px)/1 system-ui;color:#132e46}
.vsn .vr>button.active:disabled{opacity:1;background:#285745;color:white}
.vsn .stats{display:grid;grid-template-columns:repeat(3,1fr);gap:.5rem;margin-block:.8rem}
.vsn .stats span{text-align:center;background:#698bb519;border-radius:10px;padding:.5rem;font-size:.87rem}
.vsn .stats b{display:block;font-size:1.3rem}
.vsn progress{appearance:none;height:8px;border:none;border-radius:8px;background:#253347;overflow:hidden}
.vsn progress::-webkit-progress-bar{background:#253347}
.vsn progress::-webkit-progress-value{background:#92e2bc;border-radius:8px}
.vsn .vr{display:flex;gap:.55rem;align-items:center;flex-wrap:wrap;margin-block:.8rem}
.vsn h1{margin:0;flex:1;font-size:clamp(21px,3vw,31px)}
.vsn .layout{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(280px,1fr);gap:1.4rem;align-items:start}
.vsn .vboard{display:grid;direction:ltr;grid-template-columns:repeat(8,1fr);aspect-ratio:1;overflow:hidden;border-radius:12px;margin:auto;width:100%;max-width:62vh}
.vsn .vboard button{position:relative;display:grid;place-items:center;aspect-ratio:1;width:100%;height:100%;min-width:0;min-height:0;margin:0;padding:0;opacity:1;transform:none;box-shadow:none;border:none;border-radius:0;background:var(--sq);filter:none}
.vsn .vboard button:focus-visible,.vsn .vboard button:enabled:hover{outline:3px solid #1964cd;outline-offset:-4px}
.vsn .vboard button.mark{box-shadow:inset 0 0 0 5px #f6ad32}
.vsn .vboard button.error{box-shadow:inset 0 0 0 5px #db344c}
.vsn .vboard svg{width:93%;position:absolute;pointer-events:none}
.vsn .panel{border-radius:18px;padding:1rem;background:#809ac615;border:1px solid #809ac633}
.vsn .vr .active{background:#285745;color:white;border-color:#72c49d}
.vsn .tools{display:grid;grid-template-columns:repeat(6,1fr);gap:5px;direction:ltr;margin-block:.65rem}
.vsn .tools button{min-width:0;padding:3px;background:#bacfe6}
.vsn .tools button.active{background:#63c7ac;outline:2px solid #63c7ac}
.vsn .tools svg{width:100%;max-width:40px}
.vsn .coach-header{display:flex;align-items:center;gap:.75rem;margin-block:.6rem;font-size:1.1rem}
.vsn .coach-header .veyra-owl{position:relative;inset:auto;transform:none;width:60px;height:60px}
.vsn small{display:block;line-height:1.8}
.vsn progress{width:100%;accent-color:#529af2}
.vsn bdi{overflow-wrap:anywhere}
@media(max-width:730px){.vsn .layout{grid-template-columns:1fr;gap:.5rem}.vsn .vboard{max-width:min(100%,50vh)}.vsn .panel{padding:.85rem}.vsn .vr>button{padding:.55rem .65rem;font-size:.85rem}.vsn .panel p{font-size:.92rem;line-height:1.5;margin:.6rem 0}.vsn .vr{margin-block:.4rem;gap:.35rem}.vsn .coach-header{margin-block:0}}
.vsn .vr>button.primary{background:#93e2bd;color:#0b2921;font-weight:700;flex:1;min-height:46px}
.vsn .vr>button.primary:enabled:hover{background:#b1efd1}
.vsn .tools button{background:#eedec2;border:2px solid transparent}
.vsn .tools button.active{background:#b0e9cb;border-color:#1c8b62}
.vsn .vboard svg{height:93%}
.vsn .vboard{container-type:inline-size}
.vsn .vboard button[data-legal]::after{content:"";position:absolute;inset:33%;border-radius:50%;background:#16392959;pointer-events:none}
.vsn .vboard button[data-legal="capture"]::after{inset:1%;border:.86cqw solid #15322665;background:none}
.vsn .layout>*{min-width:0}
.vsn .coach-header strong{line-height:1.5}
.vsn .vboard button:enabled{cursor:pointer;touch-action:manipulation}
.vsn .stats span{font-variant-numeric:tabular-nums}
.vsn .panel small{overflow-wrap:anywhere}
.vsn .clock{font-size:1.7rem;font-variant-numeric:tabular-nums;color:#98e4c3}
.vsn .vboard .axis{color:#5b3824}
.vsn .vboard button[data-dark] .axis{color:#fff4de}
`;
const palette = ['wk','wq','wr','wb','wn','wp','bk','bq','br','bb','bn','bp'];
const sprite='/vendor/cm-chessboard/pieces/standard.svg';
const icon=(p:string)=>palette.includes(p)&&h('svg',{viewBox:'0 0 40 40',role:'img','aria-label':p},
  h('use',{href:sprite+'#'+p}));
const row = (...children:any[])=>h('div',{className:'vr'},...children);
const btn = (label:any,run:()=>void,active=false,disabled=false,primary=false)=>h('button',{type:'button',onClick:run,className:active?'active':primary?'primary':'',disabled},label);
const ltr = (label:any) => h('bdi',{dir:'ltr'},label);

function fresh() {
  return {personal:null as PersonalCard|null,personalHistory:{} as PersonalHistory,reviews:{} as Reviews,lang:0,axes:false,flip:false,tab:0,r:round(),cleared:false,best:0,attempts:0,
    index:0,streak:0,unlocked:false,...memoryTiming(memoryDeck[0].fen),manual:false,start:0,submitted:false,
    elapsed:0,speedCount:0,
    placed:{} as Board,tool:'wk',line:[] as string[],branches:[] as string[][],from:'',promotion:'q',
    calcIndex:0,ideaDepth:1,idea:0,guess:-1,target:'',result:false,correct:0,tried:0,hints:0,hinted:false,
    mode:'choose',depth:3,exact:0,tests:0,review:-1,ply:0};
}
type State = ReturnType<typeof fresh>;
function restore(raw:string|null):State|null {
  try {
    const s=JSON.parse(raw||'null');
    if(s?.personal){
      s.personal=validateCard(Chess,s.personal);
      if(!s.personal||![1,2].includes(s.tab))return null;
    }
    if(s?.personalHistory&&typeof s.personalHistory==='object'){
      s.personalHistory=Object.fromEntries(Object.entries(s.personalHistory).filter(([,x]:any)=>
        [x?.last,x?.due,x?.tries,x?.good].every(Number.isSafeInteger)).slice(0,100));
    }else if(s)s.personalHistory={};
    if(s && (s.reviews===undefined || (s.reviews && typeof s.reviews==="object" && !Array.isArray(s.reviews))) && Array.isArray(s.r?.order)&&s.r.order.length>=64&&s.r.order.length<=100&&s.r.order.every((x:string)=>squares.includes(x)) &&
      Number.isInteger(s.r.count)&&s.r.count>=0&&s.r.count<=100&&s.r.score>=0&&s.r.score<=s.r.count&&
      Array.isArray(s.r.missed)&&s.r.missed.every((x:string)=>squares.includes(x))&&
      [s.view,s.reply].every(n=>Number.isFinite(n)&&n>=5&&n<=180)&&Number.isFinite(s.start)&&
      Number.isInteger(s.calcIndex)&&calculationPositions[s.calcIndex]&&ideas[s.idea] && memoryDeck[s.index]?.fen &&
      Array.isArray(s.line) && Array.isArray(s.branches) && s.branches.length<=8 && s.placed && typeof s.placed==='object' &&
      [s.line,...s.branches].every(b=>Array.isArray(b)&&b.length<=7&&b.every(m=>typeof m==='string'&&/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m))) &&
      ['choose','place','review','illegal'].includes(s.mode)&&Number.isInteger(s.depth)&&s.depth>0&&s.depth<=7&&
      [0,1,2,3].includes(s.tab) && (!s.tab || s.tab===3 || s.cleared) &&
      (s.tab!==2 || s.unlocked)) return {...fresh(),...s};
  } catch { /* Storage may be unavailable in private mode. */ }
  return raw===null?fresh():null;
}
export function VisionSummary({userKey,en,onOpen}:any){
  if(!userKey)return null;
  let result;
  try{result=summary(localStorage.getItem('veyra.vision.v1.'+userKey))}catch{return null}
  if(!result)return null;
  return h('section',{className:'dna-actions','data-vision-summary':true},
    h('strong',null,en?'Visualisation on this device':'ראיית וריאנטים במכשיר הזה'),
    h('p',null,en?'Exact reconstructions ':'שחזורים מדויקים ',ltr(result.exact+'/'+result.tests),
      result.personal>0&&(' · '+(en?'Personal drills to revisit ':'תרגילים אישיים לחזרה ')+result.repeat)),
    h('button',{className:'archive-fetch-button',onClick:onOpen},en?'Continue training':'המשך אימון'));
}
export function VisionPage({userKey,onBack,en,dailyReview}:any) {
  const key='veyra.vision.v1.'+(userKey || 'guest');
  const storage=React.useMemo(()=>{
    try {
      const writer=snapshot(key,localStorage,(name,job)=>navigator.locks.request(name,job));
      const state=restore(writer.initial);
      return {state:state||fresh(),writer:state && navigator.locks ? writer : null};
    } catch { return {state:fresh(),writer:null}; }
  },[key]);
  React.useLayoutEffect(()=>()=>storage.writer?.cancel(),[storage]);
  const [s,set] = React.useState(()=>({...storage.state,lang:en?1:0})) as [State,(s:State)=>void];
  const [remote,setRemote]=React.useState(null);
  const readyForGames=s.tab===1||s.tab===2;
  React.useEffect(()=>{
    if(!userKey||!readyForGames)return;
    const ctrl=new AbortController();
    const timer=setTimeout(()=>ctrl.abort(),10000);
    fetch('/api/daily-analysis?action=state',{credentials:'same-origin',cache:'no-store',signal:ctrl.signal})
      .then(r=>r.ok?r.json():null).then(value=>{if(!ctrl.signal.aborted)setRemote(value)})
      .catch(()=>{}).finally(()=>clearTimeout(timer));
    return ()=>{ctrl.abort();clearTimeout(timer)};
  },[userKey,readyForGames]);
  const [cards,setCards]=React.useState([] as PersonalCard[]);
  React.useEffect(()=>{
    const local=dailyReview?.owner===userKey?dailyReview:null;
    const server=remote?.ownerId===userKey&&remote.enabled===true?remote:null;
    if(!readyForGames||!userKey||(!local?.games?.length&&!server)){
      setCards([]);return;
    }
    let worker:Worker|undefined;
    try{
      worker=new Worker(new URL('./personal-vision-worker.js',import.meta.url),{type:'module'});
      worker.onmessage=({data})=>{setCards(data);worker?.terminate()};
      worker.onerror=()=>{setCards([]);worker?.terminate()};
      worker.postMessage({userKey,local,remote:server});
    }catch{worker?.terminate();setCards([])}
    return ()=>worker?.terminate();
  },[userKey,readyForGames,dailyReview,remote]);
  const [loading,setLoading]=React.useState(false);
  const [volatile,warning]=React.useState(storage.writer?"":"unavailable");
  const [,tick]=React.useState(0);
  const askedAt=React.useRef(performance.now());
  React.useLayoutEffect(()=>{askedAt.current=performance.now()},[s.tab,s.r.count,s.r.clicked]);
  function update(change:Partial<State>) {
    const next={...s,...change};
    storage.writer?.write(JSON.stringify(next)).then((status:string)=>{
      if(status==='conflict'||status==='unavailable') warning(status);
    });
    set(next);
  }
  const t=(he:string,en:string)=>s.lang ? en : he;
  const [coords,mem,calc,idea]=[0,1,2,3].map(i=>s.tab===i);
  const card=ideas[s.idea];
  const concept='concept' in card ? Number(card.concept) : card.type;
  const line=idea?[...card.line.slice(0,s.ideaDepth)]:s.line;
  const calcFen=s.personal?.fen||calculationPositions[s.calcIndex];
  const memFen=s.personal?.fen||memoryDeck[s.index].fen;
  const play=React.useMemo(()=>replay(Chess,calc?calcFen:card.fen,line),[s.tab,calcFen,s.idea,line.join(' ')]);
  const [assessment,report]=React.useState(null as CalculationResult|null);
  const [retry,again]=React.useState(0);

  const calcReview=calc&&s.mode==='review';
  const terminal=React.useMemo(()=>{
    if(!calc||play.illegal!==-1||!line.length)return false;
    const c=new Chess(calcFen);
    for(const u of line)c.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]});
    return c.isGameOver();
  },[calc,play]);
  React.useEffect(()=>{
    report(null);
    if(!calcReview)return;
    const controller=new AbortController();
    evaluateCalculation(Chess,calcFen,[s.line],{signal:controller.signal,timeoutMs:12000})
      .then(result=>{if(!controller.signal.aborted)report(result)});
    return ()=>controller.abort();
  },[calcReview,calcFen,s.line.join(' '),retry]);
  const sound=assessment?.status==='evaluated'&&assessment.acceptedBranches.includes(0);
  const clock=()=>phase(s.start,s.view,s.reply,Date.now());
  React.useEffect(()=>{
    if(loading!==true || !mem) return;
    let active=true;
    const img=new Image();
    img.src=sprite;
    img.decode().then(()=>{
      if(active) setLoading('ready');
    }).catch(()=>{if(active) setLoading('error');});
    return ()=>{ active=false; };
  },[loading===true,s.tab]);
  React.useEffect(()=>{
    if(loading!=='ready'||!mem) return;
    const frame=requestAnimationFrame(()=>{
      setLoading(false);
      update({start:Date.now(),placed:{}});
    });
    return ()=>cancelAnimationFrame(frame);
  },[loading,s]);
  const timed=mem && !!s.start && !s.submitted;
  const time=clock();
  const expired=timed && time.step==='done';
  const comparing=mem?s.submitted:s.mode==='review';
  const placing=mem?timed && time.step==='place':s.mode==='place';
  const goal=mem?pieces(new Chess(memFen)):play.frames[play.frames.length-1];
  const wrong=differences(goal,s.placed);
  const miss=firstMiss(play.frames,s.placed);
  const score=()=>({tests:s.tests+1,exact:s.exact+Number(!wrong.length)});
  function submitMemory(){
    const exact=!wrong.length;
    const streak=exact?s.streak+1:0;
    update({...score(),reviews:s.personal?s.reviews:record(s.reviews,"memory",s.index,exact,Date.now()),
      personalHistory:s.personal?recordPersonal(s.personalHistory,'memory',s.personal,exact,Date.now()):s.personalHistory,submitted:true,streak,unlocked:s.unlocked||streak>=3});
  }
  React.useEffect(()=>{
    if(!timed) return;
    if(expired){submitMemory();return;}
    const id=setInterval(()=>tick((n:number)=>n+1),200);
    return ()=>clearInterval(id);
  },[timed,expired]);
  React.useEffect(()=>{
    if(!comparing || mem || s.ply>=play.frames.length-1) return;
    const id=setTimeout(()=>update({ply:s.ply+1}),800);
    return ()=>clearTimeout(id);
  },[s]);
  function nextMemory(){
    const index=s.personal?s.index:choose(s.reviews,'memory',s.index,memoryDeck.length,Date.now());
    return {index,personal:null,...(s.manual?{}:memoryTiming(memoryDeck[index].fen)),submitted:false,start:0,placed:{}};
  }
  const reset={personal:null,...(s.manual?{}:memoryTiming(memoryDeck[s.index].fen)),mode:'choose',guess:-1,target:'',result:false,hinted:false,from:'',placed:{},line:[],branches:[],ply:0};
  const attempt=s.r;
  const asked=attempt.order[Math.min(99,attempt.count-Number(!!attempt.clicked))];
  const hit=asked===attempt.clicked;
  const matches=s.guess===concept && (card.targets as readonly string[]).includes(s.target);
  function click(sq:string) {
    if(coords) {
      const r=answer(attempt,sq);
      if(r!==attempt) update({r,elapsed:s.elapsed+Math.max(0,performance.now()-askedAt.current),speedCount:s.speedCount+1,cleared:s.cleared||passed(r),best:Math.max(s.best,r.score),attempts:s.attempts+Number(r.count===100)});
    } else if(placing) {
      if(mem && clock().step!=='place') return;
      const placed={...s.placed};
      if(!s.tool || placed[sq]===s.tool) delete placed[sq]; else placed[sq]=s.tool;
      update({placed});
    } else if(idea && !s.result) update({target:sq});
    else if(calc && s.mode==='choose' && line.length<s.depth) {
      if(!s.from || sq===s.from) return update({from:s.from===sq?'':sq});
      const pawn=goal[s.from]?.[1]==='p';
      const promote=pawn && '18'.includes(sq[1]) ? s.promotion:'';
      update({line:[...line,s.from+sq+promote],from:''});
    }
  }
  const [inspection,inspect]=React.useState({at:'',square:''});
  function board(data:Board,enabled:boolean,marks:string[]=[],errors:string[]=[],position='') {
    // The calculation board intentionally holds the first frame. Legal moves
    // follow the current imagined position, including captures and promotions.
    const at=[s.tab,s.mode,position,enabled].join('|');
    const selected=calc&&enabled&&s.mode==='choose'?s.from:
      idea&&enabled?s.target:inspection.at===at?inspection.square:'';
    const targets=new Map<string,string>();
    if(position&&selected){
      const game=new Chess(position);
      const pawn=game.get(selected)?.type==='p';
      for(const target of legalTargetsFor(Chess,position,selected)){
        const ep=pawn&&selected[0]!==target.square[0];
        targets.set(target.square,target.capture||ep?'capture':'move');
      }
    }
    return h('div',{className:'vboard',dir:'ltr'},...(s.flip?squares.slice().reverse():squares).map((sq,i)=>
      h('button',{type:'button',key:sq,'data-square':sq,'data-dark':(i+Math.floor(i/8))%2||undefined,'aria-label':sq+(data[sq]?' '+data[sq]:''),
        'data-legal':targets.get(sq),
        disabled:!enabled&&!position,onClick:()=>enabled?click(sq):inspect({at,square:selected===sq?'':sq}),
        style:{'--sq':(i+Math.floor(i/8))%2?'#b88962':'#eedec2'},
        className:errors.includes(sq)?'error':marks.includes(sq)?'mark':''},icon(data[sq]),
        s.axes && i%8===0 && h('span',{className:'axis',style:{left:2,top:2}},sq[1]),
        s.axes && i>=56 && h('span',{className:'axis',style:{right:2,bottom:2}},sq[0]))));
  }
  const tabs=[t('משבצות','Squares'),t('זיכרון','Memory'),t('חישוב','Calculation'),t('רעיונות','Ideas')];
  const next=t('המשך','Continue');
  const ok=t('מדויק!','Exactly right!');
  const focus=t('מה השתנה? שחזר את העמדה הסופית.','What changed? Rebuild the final position.');
  let prompt:any,grid:any,controls:any;
  if(coords) {
    prompt=attempt.clicked?(hit?ok:t('סימנת','You picked')+' '+attempt.clicked+' · '+t('היעד','Target')+' '+asked):t('איפה','Where is')+' '+asked+'?';
    grid=board({},!attempt.clicked,attempt.clicked?[asked]:[],hit?[]:[attempt.clicked]);
    controls=h('div',null,
      h('strong',null,t('שאלה ','Question '),ltr(Math.min(100,attempt.count+Number(!attempt.clicked))+'/100')),
      h('progress',{max:100,value:attempt.count}),
      h('div',{className:'stats'},...[t('נכונות','Correct'),t('שיא','Best'),t('סבבים','Rounds')].map((label,i)=>h('span',null,label,h('b',null,[attempt.score,s.best,s.attempts][i])))),
      !attempt.clicked&&s.speedCount>0&&h('small',null,t('זמן ממוצע למשבצת','Average time per square'),' ',ltr((s.elapsed/1000/s.speedCount).toFixed(1)+' s')),
      !attempt.clicked&&h('p',null,t('כל 64 המשבצות ועוד 36 חזרות. כדי לפתוח את שלב הזיכרון צריך 100 תשובות נכונות בסבב אחד.','All 64 squares plus 36 reviews. Score 100/100 in one round to unlock memory.')),
      attempt.clicked && row(attempt.count<100?btn(next,()=>update({r:{...attempt,clicked:''}}),false,false,true):
        btn(t('סבב חדש','New round'),()=>update({r:round(),elapsed:0,speedCount:0})),passed(attempt)&&btn(tabs[1],()=>update({...reset,tab:1}))));
  } else if(placing) {
    grid=board(s.placed,true);
    prompt=mem?t('שחזר את העמדה מהזיכרון.','Rebuild from memory.'):focus;
    controls=h('div',null,mem && h('strong',{className:'clock'},ltr(time.seconds+' s')),
      h('small',null,t('בחר כלי ואז משבצת. לחיצה נוספת מסירה אותו.','Pick a piece, then a square. Tap again to remove.')),
      h('div',{className:'tools'},...palette.map(p=>btn(icon(p),()=>update({tool:p}),s.tool===p))),
      row(btn(t('מחק','Eraser'),()=>update({tool:''}),!s.tool),btn(t('בדיקה','Check'),()=>{
        if(mem) submitMemory();
        else update({...score(),reviews:idea?record(s.reviews,'idea',s.idea,!wrong.length&&matches&&!s.hinted,Date.now()):s.reviews,mode:'review',ply:0});
      })));
  } else if(comparing) {
    prompt=!wrong.length?(calc?t('השחזור מדויק.','Exact reconstruction.'):ok):mem?t('בדוק את המשבצות באדום.','Check the red squares.'):
      (miss.ply?t('השינוי הראשון שהוחמץ','First missed change')+' '+play.names[miss.ply-1]:t('משבצת שלא השתנתה','Unchanged square'))+' · '+miss.sq;
    if(mem&&!wrong.length)prompt=s.personal?t('זכרת את העמדה מהמשחק שלך.','You remembered your game position.'):memoryDeck[s.index].tip[s.lang];
    grid=h('div',null,h('small',null,mem?t('מקור','Original'):ltr(play.names.slice(0,s.ply).join(' ') || '0')),
      board(mem?goal:play.frames[s.ply],false,mem?[]:s.ply?differences(play.frames[s.ply-1],play.frames[s.ply]):[],mem||s.ply===play.names.length?wrong:[],mem?memFen:play.positions[s.ply]));
    controls=h('div',null,
      s.personal&&h('p',{'data-comparison':true},t('במשחק שלך ','You played '),ltr(s.personal.played),
        t(' · חלופת Chessy ',' · Chessy alternative '),ltr(s.personal.suggested)),
      calc&&h('p',{'data-assessment':assessment?.status||'pending',role:'status'},
        assessment?.firstMistake? h(React.Fragment,null,t('בחצי מסע ','At ply '),assessment.firstMistake.ply,t(' בדקו את ',' consider '),ltr(assessment.firstMistake.best),t(' במקום ',' instead of '),ltr(assessment.firstMistake.played),'.'):assessment?assessment.feedback[s.lang]:t('Chessy בודק את הקו…','Chessy is checking your line…')),
      calc&&assessment&&assessment.status!=='evaluated'&&row(btn(t('בדיקה חוזרת','Retry analysis'),()=>again(retry+1))),
      h('small',null,t('השחזור שלך','Your reconstruction'),' · ',t('הבדלים','Differences'),' ',wrong.length),
      board(s.placed,false,[],wrong),row(!mem&&btn(t('נגן שוב','Replay'),()=>update({ply:0})),
      mem?btn(next,()=>update(nextMemory())):
        btn(next,()=>{
          const retry=wrong.length || (idea && !matches);
          if(calc){
            const exact=!wrong.length&&sound;
            if(s.personal)return update({...reset,
              personalHistory:assessment?.status==='evaluated'?recordPersonal(s.personalHistory,'calc',s.personal,exact,Date.now()):s.personalHistory,
              depth:exact?Math.min(7,s.depth+1):s.depth});
            const reviews=record(s.reviews,'calc',s.calcIndex,exact,Date.now());
            return update({...reset,reviews,calcIndex:choose(reviews,'calc',s.calcIndex,calculationPositions.length,Date.now()),
              depth:exact?Math.min(7,s.depth+1):s.depth});
          }
          update({...reset,idea:choose(s.reviews,'idea',s.idea,ideas.length,Date.now()),
            ideaDepth:!retry && !s.hinted ? Math.min(5,s.ideaDepth+1):s.ideaDepth});
        },false,calc&&!assessment,true),mem && s.unlocked && btn(tabs[2],()=>update({...reset,...nextMemory(),tab:2}))));
  } else if(mem) {
    grid=board((loading==='ready' || (timed && time.step==='watch'))?goal:{},false,[],[],timed&&time.step==='watch'?memFen:'');
    prompt=timed?t('זכור איפה כל כלי נמצא.','Remember each piece.'):t('מוכנים לזכור את העמדה?','Ready to memorise the board?');
    const setting=(label:string,field:'view'|'reply')=>row(label,btn('−',()=>update({manual:true,[field]:s[field]-5}),false,s[field]<=5),
      s[field]+' s',btn('+',()=>update({manual:true,[field]:s[field]+5}),false,s[field]>=180));
    controls=h('div',null,timed?h('strong',{className:'clock'},ltr(time.seconds+' s')):h('div',null,
      h('small',null,t('כלים בעמדה','Pieces on board'),' · ',Object.keys(goal).length),
      setting(t('צפייה','Study'),'view'),setting(t('מענה','Answer'),'reply'),
      s.manual&&row(btn(t('זמנים לפי הקושי','Adaptive timers'),()=>update({manual:false,...memoryTiming(memFen)}))),
      row(btn(loading==='error'?t('טעינת הכלים נכשלה. נסה שוב','Pieces unavailable. Retry'):loading?'…':t('התחלה','Start'),()=>setLoading(true),false,loading===true||loading==='ready',true))),
      h('p',null,t('שלושה שחזורים מושלמים ברצף פותחים חישוב. רצף נוכחי','Three perfect recalls unlock calculation. Current streak'),' ',s.streak));
  } else if(idea) {
    const choices=ideaConceptNames.map(names=>names[s.lang]);
    // Four choices keep the question compact without always putting the right one first.
    const options=Array.from({length:4},(_,i)=>(concept+choices.length+i-(s.idea%4))%choices.length);
    grid=board(play.frames[0],!s.result,s.result?[...card.targets]:[s.target],s.result&&!matches&&!(card.targets as readonly string[]).includes(s.target)?[s.target]:[],card.fen);
    prompt=s.result?card.why[s.lang]:card.cue[s.lang];
    controls=s.result?h('div',null,h('strong',null,matches?ok:choices[concept]),h('p',null,t('דמיין את הרצף','Visualise this line')),
      ltr(play.names.join(' ')),row(btn(t('לשחזור','Reconstruct'),()=>update({mode:'place',placed:{}})))):
      h('div',null,h('small',null,t('בחר רעיון וסמן משבצת.','Pick an idea and mark a square.')),
      row(...options.map(i=>btn(choices[i],()=>update({guess:i}),s.guess===i))),
      row(s.ideaDepth<4 && btn(t('רמז','Hint'),()=>update({hinted:true,hints:s.hints+1,guess:concept}),false,s.hinted),
      btn(t('בדיקה','Check'),()=>update({result:true,tried:s.tried+1,correct:s.correct+Number(matches)}),false,s.guess<0 || !s.target)));
  } else {
    prompt=calcFen.split(' ')[1]==='w'?t('לבן מתחיל. דמיינו את התגובה ואת ההמשך.','White to move. Visualise the reply and continuation.'):
      t('שחור מתחיל. דמיינו את התגובה ואת ההמשך.','Black to move. Visualise the reply and continuation.');
    grid=board(play.frames[0],!terminal&&line.length<s.depth&&s.mode==='choose',[s.from],[],play.illegal===-1?play.positions[play.positions.length-1]:'');
    controls=h('div',null,h('small',null,t('לחץ על מוצא ויעד לכל חצי מסע. נבדוק חוקיות ושחזור.','Tap from and to for each ply. We check legality and recall.')),
      !s.personal&&row(btn(t('עמדה אחרת','Change position'),()=>update({...reset,calcIndex:(s.calcIndex+1)%calculationPositions.length}),false,!!s.branches.length || !!line.length),
        ltr((s.calcIndex+1)+'/'+calculationPositions.length)),
      row(ltr(line.length+'/'+s.depth),ltr(line.join(' '))),
      s.from&&goal[s.from]?.[1]==='p'&&'27'.includes(s.from[1])&&row(t('הכתרה','Promote'),...['q','r','b','n'].map(p=>btn(p.toUpperCase(),()=>update({promotion:p}),s.promotion===p))),
      row(btn(t('ביטול','Undo'),()=>update({from:'',line:line.slice(0,-1),mode:'choose'}),false,!line.length),
        btn(t('שמור ענף','Save branch'),()=>update({branches:[...s.branches,line],line:[],from:''}),false,!line.length||s.branches.length>=8||play.illegal>=0)),
      ...s.branches.map(b=>row(btn(ltr(b.join(' ')),()=>update({line:b,from:'',mode:'choose'})))),
      s.mode==='illegal'&&h('p',null,t('מסע לא חוקי','Illegal move'),' ',play.illegal+1,' · ',ltr(line[play.illegal])),
      row(btn(t('הגש קו','Submit line'),()=>update({mode:play.illegal>=0?'illegal':'place',placed:{},from:''}),false,!terminal&&line.length!==s.depth,true)));
  }
  const canSwitch=(mem&&!timed&&!s.submitted&&loading!==true&&loading!=='ready')||
    (calc&&s.mode==='choose'&&!s.from&&!s.line.length&&!s.branches.length);
  const nextCard=canSwitch&&choosePersonal(cards,s.personalHistory,mem?'memory':'calc',Date.now());
  const picker=canSwitch&&(s.personal||nextCard)&&row(
    btn(s.personal?t('חזרה למאגר','Back to the deck'):t('אימון מהמשחקים שלי','Train from my games'),()=>{
      const personal=s.personal?null:nextCard;
      update({...reset,personal,...(mem&&personal&&!s.manual?memoryTiming(personal.fen):{})});
    }));
  return h('section',{className:'vsn','data-view':tabs[s.tab],'data-mode':mem?(s.submitted?'review':timed?time.step:'idle'):s.mode,dir:s.lang?'ltr':'rtl',lang:s.lang?'en':'he'},h('style',null,css),
    row(btn(t('חזרה','Back'),onBack),h('h1',null,t('ראיית וריאנטים','Visualisation')),btn(s.lang?'עברית':'English',()=>{toggleLang();update({lang:1-s.lang})})),
    row(...tabs.map((title,i)=>btn(title,()=>update({...reset,tab:i}),i===s.tab,i===s.tab || loading===true || loading==='ready' || timed || (i===1&&!s.cleared)||(i===2&&!s.unlocked)|| (mem&&s.submitted))),
      btn(s.flip?t('לבן למטה','White below'):t('שחור למטה','Black below'),()=>update({flip:!s.flip}),false,timed),btn(t('צירים','Axes'),()=>update({axes:!s.axes}),s.axes)),
    volatile&&h('p',{role:'alert'},volatile==='conflict'?t('ההתקדמות השתנתה בלשונית אחרת. השמירה נעצרה. יש לרענן כדי לטעון אותה.','Another tab changed your progress. Saving paused. Reload to restore it.'):t('אין אפשרות לשמור במכשיר הזה.','Storage unavailable on this device.')),
    h('div',{className:'coach-header'},h(Owl,{kind:'neutral',lang:s.lang?'en':'he'}),h('strong',{'aria-live':'polite'},prompt)),
    h('div',{className:'layout'},grid,h('div',{className:'panel'},
      s.personal&&h('small',{'data-personal':true},s.personal.rank?
        t('מהמשחק שלך · עמדה לתיקון','Your game · review a mistake'):
        t('מהמשחק שלך · השוואת אפשרויות','Your game · compare options')),
      controls,picker)),
    row(h('small',null,t('זיהוי','Ideas'),' ',ltr(s.correct+'/'+s.tried),' · ',t('שחזור','Recall'),' ',ltr(s.exact+'/'+s.tests),' · ',t('עומק חישוב','Calculation depth'),' ',s.depth,' · ',t('רמזים','Hints'),' ',s.hints)));
}
