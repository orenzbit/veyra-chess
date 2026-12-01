import type { AdaptiveBotSnapshot } from './past-you-bot.js';

interface MonthlyIndex {
  versions: string[];
  collectionError?: string;
  example?: {month:string;fen:string;san:string};
  live?: {month:string;fen:string;san:string;phase:string};
  specials: {month:string; reason:{speed:string; gain?:number; kind?:string; drop?:number}}[];
  latest: {month:string; status:string; detail:{message?:string; reason?:string; report?:{reasons:string[]}; example?:{fen:string;san:string}}} | null;
}

export function PrivateMonthlyPanel({onPlayBot,ownerId}: {ownerId:string;onPlayBot:(bot:AdaptiveBotSnapshot)=>void}) {
  const React=(globalThis as any).React, h=React.createElement;
  const [index,setIndex]=React.useState(null as MonthlyIndex|null);
  const [busy,setBusy]=React.useState(false), [error,setError]=React.useState('');
  const request=React.useRef(null as AbortController|null);
  const Board=React.useMemo(()=>React.lazy(()=>import('./bot-courses-ui.js').then(m=>({default:m.CourseBoard}))),[]);
  const showBoard=(example:{fen:string;san:string})=>h(React.Suspense,{fallback:null},
    h(Board,{fen:example.fen,orientation:example.fen.split(' ')[1]==='b'?'black':'white',arrows:[],interactive:false}));
  React.useEffect(()=>{
    const controller=new AbortController();
    let pending=false;
    const refresh=()=>{if(pending)return;pending=true;fetch('/api/private-monthly',{credentials:'same-origin',signal:controller.signal})
      .then(async r=>{if(r.ok) {const data=await r.json();if(!controller.signal.aborted) setIndex(data);}else if(!controller.signal.aborted && [401,403,404].includes(r.status)){request.current?.abort();setIndex(null);}})
      .catch(()=>{}).finally(()=>{pending=false;});};
    refresh();const timer=setInterval(refresh,15000);
    return ()=>{clearInterval(timer);controller.abort();request.current?.abort();};
  },[]);
  if(!index) return null;
  const play=async(month:string)=>{
    request.current?.abort();
    const controller=new AbortController(); request.current=controller;
    setBusy(true);setError('');
    try{
      const r=await fetch('/api/private-monthly?month='+encodeURIComponent(month),{credentials:'same-origin',signal:controller.signal});
      if(!r.ok) throw Error();
      const snap=await r.json();
      if(snap.version!==month || !snap.isAdaptivePersonalBot) throw Error();
      if(!controller.signal.aborted) onPlayBot({...snap,ownerUserId:ownerId});
    }catch{if(!controller.signal.aborted)setError('טעינת הגרסה נכשלה. אפשר לנסות שוב.');}
    finally{if(!controller.signal.aborted)setBusy(false);}
  };
  const launch=(month:string,title:string)=>h('button',{key:month,className:'evo-action-btn',disabled:busy,'data-monthly-version':month,onClick:()=>play(month)},title+' · '+month);
  const latest=index.latest;
  const message=latest?.detail.message || (latest?.status==='approved'?'הגרסה אושרה למשחק':latest?.detail.report?.reasons.join(' · '));
  return h('section',{className:'evo-personal-block','data-private-monthly':'true'},
    h('h3',null,'הבוט החודשי של אורן'),
    index.collectionError && h('p',{role:'status'},index.collectionError),
    latest && h('p',{role:'status'},latest.month+' · '+message+(latest.detail.reason?' · '+latest.detail.reason:'')),
    index.live && h('div',{role:'status'},h('p',null,'הבוט מעבד כעת משחק לקראת גרסת '+index.live.month+'. המהלך ששיחקת בעמדה הזאת היה '+index.live.san),showBoard(index.live)),
    index.versions[0] && launch(index.versions[0],'אורן מעודכן'),
    index.versions[1] && launch(index.versions[1],'אורן לפני חודש'),
    index.specials.map((s:MonthlyIndex['specials'][number])=>h('div',{key:s.month},launch(s.month,'חודש מיוחד'),h('span',null,s.reason.kind==='missed-mate-in-one' ? ' ירידה של '+Math.round(s.reason.drop||0)+' נקודות אחוז בהחמצת מט במסע אחד בקצב '+s.reason.speed : ' עלייה של '+s.reason.gain+' נקודות בחציון הדירוג בקצב '+s.reason.speed))),
    index.versions.length>2 && h('details',null,h('summary',null,'ארכיון לפי חודש'),index.versions.slice(2).map((month:string)=>launch(month,'שחק מול גרסת הארכיון'))),
    index.example && h('details',null,h('summary',null,'דוגמה ממשחק ששימש לאימון גרסת '+index.example.month),h('p',null,'המהלך ששיחקת בעמדה הזאת היה '+index.example.san),showBoard(index.example)),
    error && h('p',{role:'alert'},error));
}
