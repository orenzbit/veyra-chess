import { lineSteps, reviewMoveExplanation, capturedPieceDescription, attacksFrom, readBoard } from './coach-explain.js';
import { reviewScoreText } from './review-metrics.js';

export function decisionHints(Chess,fen:string,target:string):string[] {
  try {
    const [m]=lineSteps(Chess,fen,[target]);
    if(!m)return [];
    const idea=m.san.endsWith('#')?'חפש שח שאין ממנו דרך מילוט.':m.san.endsWith('+')?'בדוק אילו מסעים נותנים שח.':
      m.captured?'בדוק מה אפשר ללכוד ומה תהיה התגובה.':m.san.startsWith('O-')?'בדוק איך להעביר את המלך למחסה.':
      'בדוק אילו משבצות אפשר לכסות בעזרת '+({p:'רגלי',b:'רץ',q:'מלכה',r:'צריח',k:'מלך',n:'פרש'}[new Chess(fen).get(m.from).type])+'.';
    return [idea,'חפש מסע מהמשבצת '+m.from+'.','נסה '+m.san+'.'];
  }catch{return [];}
}

export async function checkDecision(Chess,analyze,fen:string,uci:string,target:string,original=''){
  const [move]=lineSteps(Chess,fen,[uci]);
  if(!move)throw Error('illegal');
  const position=new Chess(move.fenAfter);
  const result=async (step)=>analyze(fen,step.fenAfter,{...step,promotion:step.uci[4]});
  const mate=position.isCheckmate();
  const r=mate?null:await result(move);
  const draw=!mate&&position.isDraw();
  const reply=r?.afterBestUci&&!draw?lineSteps(Chess,move.fenAfter,[r.afterBestUci])[0]:null;
  const sign=move.color==='w'?1:-1;
  if(!mate&&(![r?.bestScore,r?.afterScore,r?.whiteChanceBest,r?.whiteChanceAfter].every(Number.isFinite)
    ||!lineSteps(Chess,fen,[r.bestUci]).length||(!draw&&!reply)))throw Error('missing evidence');
  const best=sign*r?.bestScore, after=draw?0:sign*r?.afterScore;
  const gap=sign*(r?.whiteChanceBest-(draw?50:r?.whiteChanceAfter));
  const preservesMate=best<90000||after>=90000;
  // A close winning chance in a saturated position cannot justify a material loss.
  const sound=mate||r.bestUci===uci||(preservesMate&&gap<=1&&after>=best-50);
  const kind=sound?(uci===target?'correct':'alternative'):gap>3||!preservesMate||after<=-90000?'mistake':'uncertain';
  const line=[move,reply].filter(Boolean);
  const fact=reviewMoveExplanation(Chess,fen,uci,{afterBestUci:reply?.uci});
  const evaluation=mate?'':draw?' העמדה היא תיקו.':
    ' הערכה ללבן לפני ואחרי המסע '+reviewScoreText(r.bestScore)+' ← '+reviewScoreText(r.afterScore)+'.';
  let comparison='';
  if(sound&&original&&original!==uci){
    const [old]=lineSteps(Chess,fen,[original]);
    try{
      const previous=old&&await result(old);
      const take=previous?.afterBestUci&&lineSteps(Chess,old.fenAfter,[previous.afterBestUci])[0];
      const board=readBoard(position),square=take?.capturedSquare;
      if(square&&board.get(square)?.color===move.color&&attacksFrom(board,move.to).includes(square)){
        comparison=' במשחק '+old.san+' אפשר '+take.san+' ולכידה של '+capturedPieceDescription(take)+'. כעת הכלי ב־'+move.to+' מגן על '+square+'.';
      }
    }catch{ /* No comparison without a verified reply. */ }
  }
  return {kind,move,reply,line:line.map(s=>s.san).join(' '),fen:reply?.fenAfter||move.fenAfter,
    text:fact+comparison+evaluation};
}

// A keyboard route through the same move checker as the board, including promotion.
export function MoveEntry({onMove}){
  const h=React.createElement;
  const [error,setError]=React.useState('');
  return h('details',null,h('summary',null,'הקלדה במקום גרירה'),
    h('form',{dir:'ltr',onSubmit:e=>{
      e.preventDefault();
      const input=e.currentTarget.elements.move,uci=input.value.trim().toLowerCase();
      if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)||!onMove(uci)){
        setError('בדוק את משבצות המוצא והיעד ואת חוקיות המסע.');return;
      }
      setError('');input.value='';
    }},h('input',{name:'move',size:7,maxLength:5,placeholder:'e2e4','aria-label':'מסע בפורמט UCI'}),
      h('button',{type:'submit'},'בדיקת מסע')),
    error&&h('span',{role:'alert'},error));
}
