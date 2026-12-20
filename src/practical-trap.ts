import {lineSteps} from './coach-explain.js';
import {reviewScoreText} from './review-metrics.js';

import {trickyBadge} from './move-class-style.js';

const archive='3328542bf79be8aedc4766e498e8aae60bd30fc50f1a7b4cae61d348fb313aaf';
const digest='01b05f46edadbce426aa0590259aa998b582092f80abdd96b76b822cadc1b0d7';
let cachedSample;
async function loadSample(signal:AbortSignal){
  if(cachedSample)return cachedSample;
  const r=await fetch('/data/move-replies.json',{signal});
  if(!r.ok)throw Error('sample unavailable');
  const body=await r.arrayBuffer();
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',body));
  if(Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')!==digest)throw Error('sample mismatch');
  cachedSample=JSON.parse(new TextDecoder().decode(body));
  return cachedSample;
}

function legal(c){return c.moves({verbose:true}).map(m=>m.from+m.to+(m.promotion||''));}

// Exact position including turn, castling rights and a legally usable en-passant target.
export function historicalReplies(Chess,fen:string,sample){
  if(sample?.source!=='chess-games-dataset'||sample.archive!==archive||sample.schema!==1||sample.games!==1287)return null;
  const board=new Chess(fen),moves=board.moves({verbose:true});
  const fields=fen.split(' ').slice(0,4);
  if(!moves.some(m=>m.flags?.includes('e')))fields[3]='-';
  const counts=sample.positions?.[fields.join(' ')];
  if(!counts||typeof counts!=='object')return null;
  const options=new Set(legal(board));
  let total=0;
  for(const [uci,n] of Object.entries<number>(counts)){
    if(!options.has(uci)||!Number.isSafeInteger(n)||n<=0)return null;
    total+=n;
  }
  return total>=5&&total<=sample.games?{counts,total}:null;
}

// Non-probabilistic, conservative screen. All roots must finish at a common depth.
export function trapCandidate(Chess,fen:string,played:string,roots,replies,sample=null){
  const c=new Chess(fen);
  const [move]=lineSteps(Chess,fen,[played]);
  if(!move||c.isDraw())return null;
  const next=new Chess(move.fenAfter);
  if(next.isDraw()||next.isCheckmate())return null;
  const complete=(board,rows)=>{
    const moves=legal(board);
    return Array.isArray(rows)&&rows.length===moves.length&&moves.every(uci=>
      rows.some(r=>r?.pv?.[0]===uci&&Number.isFinite(r.score)&&r.depth===roots[0].depth));
  };
  if(!roots?.length||roots[0].depth<4||!complete(c,roots)||!complete(next,replies))return null;
  const sign=c.turn()==='w'?1:-1;
  const score=r=>sign*r.score;
  const actual=score(roots.find(r=>r.pv[0]===played));
  const top=Math.max(...roots.map(score));
  const better=roots.filter(r=>score(r)>actual);
  if(better.length<2||top-actual>150||Math.abs(actual)>500)return null;
  const sorted=[...replies].sort((a,b)=>score(a)-score(b));
  const defense=score(sorted[0]);
  if(Math.abs(defense-actual)>80)return null;
  const safe=sorted.filter(r=>score(r)-defense<=35).map(r=>lineSteps(Chess,move.fenAfter,r.pv.slice(0,1))[0].san);
  const historical=historicalReplies(Chess,move.fenAfter,sample);
  const count=r=>historical?.counts[r.pv[0]]||0;
  const observedDefenses=sorted.filter(r=>score(r)-defense<=35).reduce((n,r)=>n+count(r),0);
  // A frequent human response can be a quiet move. Never waive the engine loss,
  // concrete connection to the played move, or the two-depth agreement.
  for(const r of [...sorted].sort((a,b)=>count(b)-count(a))){
    if(score(r)-defense<180||score(r)<100)continue;
    const [bait,punishment]=lineSteps(Chess,move.fenAfter,r.pv.slice(0,2));
    const frequent=historical&&historical.total>=10&&count(r)>=3&&count(r)/historical.total>=.1;
    if(!bait||!punishment||(!frequent&&!bait.captured&&!bait.san.endsWith('+')))continue;
    if(!punishment.captured&&!/[+#]$/.test(punishment.san))continue;
    // A hanging reply followed by an ordinary recapture (e.g. 1.e4 a6 2.Bxa6 Nxa6)
    // is insufficient. Require a concrete link to the candidate move as well.
    if(punishment.capturedSquare===bait.to)continue;
    if(bait.capturedSquare!==move.to&&punishment.from!==move.to)continue;
    if(new Chess(bait.fenAfter).isDraw()||new Chess(punishment.fenAfter).isDraw())continue;
    return {rank:better.length+1,loss:top-actual,safe,bait:bait.san,punishment:punishment.san,
      evidence:historical?{total:historical.total,bait:count(r),defenses:observedDefenses}:null,
      after:reviewScoreText(r.score),defended:reviewScoreText(sorted[0].score)};
  }
  return null;
}

export async function investigateTrap(Chess,ask,fen,played,sample=null){
  const [move]=lineSteps(Chess,fen,[played]);
  if(!move)return null;
  const scan=(fen,depth)=>ask({type:'root-comparison',fen,depth,alternatives:legal(new Chess(fen))});
  let prior;
  for(const depth of [4,5]){
    const roots=await scan(fen,depth);
    const replies=await scan(move.fenAfter,depth);
    if(![roots,replies].every(set=>Array.isArray(set)&&set.length&&set.every(r=>r?.depth===depth)))return null;
    const found=trapCandidate(Chess,fen,played,roots,replies,sample);
    if(!found||prior&&(prior.bait!==found.bait||prior.punishment!==found.punishment||!found.safe.some(m=>prior.safe.includes(m))))return null;
    prior=found;
  }
  return prior;
}

export function TrapCheck({Chess,ask,fen,played,known,save}){
  const h=React.createElement;
  const [status,set]=React.useState('');
  const request=React.useRef(null);
  React.useEffect(()=>()=>request.current?.abort(),[]);
  const check=async()=>{
    request.current?.abort();
    const ctrl=new AbortController();
    request.current=ctrl;
    set('busy');
    try{
      let sample=null;
      const download=new AbortController();
      const stop=()=>download.abort();
      ctrl.signal.addEventListener('abort',stop,{once:true});
      const timer=setTimeout(stop,4500);
      try{sample=await loadSample(download.signal);}catch{}finally{
        clearTimeout(timer);
        ctrl.signal.removeEventListener('abort',stop);
      }
      if(ctrl.signal.aborted)return;
      const result=await investigateTrap(Chess,req=>{
        if(ctrl.signal.aborted)throw Error('cancelled');
        return ask(req);
      },fen,played,sample);
      if(ctrl.signal.aborted)return;
      const after=lineSteps(Chess,fen,[played])[0]?.fenAfter;
      const total=after&&historicalReplies(Chess,after,sample)?.total;
      save({result,total,unavailable:!sample});
      set('');
    }catch{if(!ctrl.signal.aborted)set('failed');}
  };
  const r=known?.result,e=r?.evidence;
  return h('section',{'data-trap-check':true},
    h('button',{disabled:status==='busy',onClick:check},status==='busy'?'בודק תגובות…':'בדיקת מהלך טריקי'),
    status==='failed'&&h('p',{role:'alert'},'החיפוש לא הושלם. אפשר לנסות שוב.'),
    known&&!status&&h('div',{className:'tricky-note',role:'status'},
      r&&trickyBadge(32),
      h('div',null,
        r?h('div',null,h('strong',null,'מהלך טריקי אפשרי'),
          h('p',null,'דירוג '+r.rank+' בעומק 5 · הפסד '+r.loss+' מאיות רגלי.'),
          h('p',null,'תגובה מפתה אפשרית ',h('bdi',{dir:'ltr'},r.bait),' מאפשרת ',h('bdi',{dir:'ltr'},r.punishment+' ('+r.after+')'),'.'),
          h('p',null,'הגנות לפי המנוע ',h('bdi',{dir:'ltr'},r.safe.join(', ')),' · הטובה ביותר ',h('bdi',{dir:'ltr'},r.defended),'. ההערכות ללבן.')):
          h('p',null,'לא נמצאה מלכודת שעומדת בתנאים בשני עומקי החיפוש.'),
        h('small',{'data-trap-sample':known.total||0},known.unavailable?'מאגר המהלכים לא זמין. הבדיקה מבוססת על המנוע בלבד.':
          e?'במאגר המהלכים, '+e.bait+' מתוך '+e.total+' משחקים המשיכו ב־'+r.bait+' וב־'+e.defenses+' נבחרה אחת ההגנות.':
          known.total?'נבדקו תגובות מתוך '+known.total+' משחקים במאגר המהלכים.':'פחות מחמישה משחקים תואמים במאגר המהלכים. הבדיקה מבוססת על המנוע בלבד.',
          ' המדגם כולל משחקים מוכרעים בלבד. אין אומדן לפי רמה, זמן או כוונת השחקן.'))));
}
