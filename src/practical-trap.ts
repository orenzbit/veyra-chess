import {lineSteps} from './coach-explain.js';
import {reviewScoreText} from './review-metrics.js';

function legal(c){return c.moves({verbose:true}).map(m=>m.from+m.to+(m.promotion||''));}

// Non-probabilistic, conservative screen. All roots must finish at a common depth.
export function trapCandidate(Chess,fen:string,played:string,roots,replies){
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
  for(const r of sorted){
    if(score(r)-defense<180||score(r)<100)continue;
    const [bait,punishment]=lineSteps(Chess,move.fenAfter,r.pv.slice(0,2));
    if(!bait||!punishment||(!bait.captured&&!bait.san.endsWith('+')))continue;
    if(!punishment.captured&&!/[+#]$/.test(punishment.san))continue;
    // A hanging reply followed by an ordinary recapture (e.g. 1.e4 a6 2.Bxa6 Nxa6)
    // is insufficient. Require a concrete link to the candidate move as well.
    if(punishment.capturedSquare===bait.to)continue;
    if(bait.capturedSquare!==move.to&&punishment.from!==move.to)continue;
    if(new Chess(bait.fenAfter).isDraw()||new Chess(punishment.fenAfter).isDraw())continue;
    return {rank:better.length+1,loss:top-actual,safe,bait:bait.san,punishment:punishment.san,
      after:reviewScoreText(r.score),defended:reviewScoreText(sorted[0].score)};
  }
  return null;
}

export async function investigateTrap(Chess,ask,fen,played){
  const [move]=lineSteps(Chess,fen,[played]);
  if(!move)return null;
  const scan=(fen,depth)=>ask({type:'root-comparison',fen,depth,alternatives:legal(new Chess(fen))});
  let prior;
  for(const depth of [4,5]){
    const roots=await scan(fen,depth);
    const replies=await scan(move.fenAfter,depth);
    const found=trapCandidate(Chess,fen,played,roots,replies);
    if(!found||prior&&(prior.bait!==found.bait||prior.punishment!==found.punishment||!found.safe.some(m=>prior.safe.includes(m))))return null;
    prior=found;
  }
  return prior;
}

export function TrapCheck({Chess,ask,fen,played}){
  const h=React.createElement;
  const [state,set]=React.useState(null);
  const alive=React.useRef(true);
  React.useEffect(()=>()=>{alive.current=false;},[]);
  const check=async()=>{
    set('busy');
    try{
      const result=await investigateTrap(Chess,req=>{if(!alive.current)throw Error();return ask(req);},fen,played);
      if(alive.current)set(result||'none');
    }catch{if(alive.current)set('failed');}
  };
  return h('section',null,h('button',{disabled:state==='busy',onClick:check},state==='busy'?'בודק תגובות…':'בדיקת מהלך טריקי'),
    state&&state!=='busy'&&h('p',{role:'status'},state==='failed'?'החיפוש לא הושלם. אין מסקנה.':state==='none'?'אין ראיה מספקת למלכודת בשני עומקי החיפוש.':
    'מהלך טריקי אפשרי · דירוג '+state.rank+' בעומק 5, הפסד '+state.loss+' מאיות רגלי. תגובה שעשויה לפתות '+state.bait+' מאפשרת '+state.punishment+' ('+state.after+'). הגנות לפי המנוע '+state.safe.join(', ')+' (הטובה ביותר '+state.defended+'). הערכות ללבן. אין נתוני שכיחות אנושיים או מידע על כוונת השחקן.'));
}
