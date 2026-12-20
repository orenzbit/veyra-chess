import { lineSteps, reviewMoveExplanation, capturedPieceDescription, attacksFrom, readBoard } from './coach-explain.js';
import { reviewScoreText } from './review-metrics.js';

export function decisionHints(Chess,fen:string,target:string):string[] {
  try {
    const [m]=lineSteps(Chess,fen,[target]);
    if(!m)return [];
    const names={p:'רגלי',b:'רץ',q:'מלכה',r:'צריח',k:'מלך',n:'פרש'};
    const piece=names[new Chess(fen).get(m.from).type];
    const board=readBoard(new Chess(m.fenAfter));
    const attacks=attacksFrom(board,m.to).filter(s=>s!==m.from);
    const targetSquare=attacks.find(s=>board.has(s)&&board.get(s).color!==m.color);
    const cover=attacks.find(s=>['e4','d4','e5','d5'].includes(s))||attacks[0];
    const task=m.san.endsWith('#')?'לתת שח שאין ממנו דרך מילוט':
      m.san.endsWith('+')?'לתת שח':m.captured?'ללכוד את ה'+names[m.captured]:
      m.san.startsWith('O-')?'להצריח כדי להעביר את המלך למחסה':
      targetSquare?'לתקוף את ה'+names[board.get(targetSquare).type]+' ב־'+targetSquare:
      cover?'לשלוט ב־'+cover:'להגיע לשורת ההכתרה';
    return ['חפש איך להשתמש ב'+piece+' מ־'+m.from+' כדי '+task+'.',
      'נסה '+m.san+' ('+m.from+' → '+m.to+').'];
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
      if(square===move.from&&take.color!==move.color&&old.from!==move.from){
        comparison=' במשחק '+old.san+' אפשר '+take.san+'. כעת הכלי עזב את '+move.from+' ולכן אותה לכידה כבר אינה אפשרית.';
      }else if(square&&board.get(square)?.color===move.color&&attacksFrom(board,move.to).includes(square)){
        comparison=' במשחק '+old.san+' אפשר '+take.san+' ולכידה של '+capturedPieceDescription(take)+'. כעת הכלי ב־'+move.to+' מגן על '+square+'.';
      }
    }catch{ /* No comparison without a verified reply. */ }
  }
  return {kind,move,reply,line:line.map(s=>s.san).join(' '),fen:reply?.fenAfter||move.fenAfter,
    text:fact+comparison+evaluation} as const;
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

// Render only the legal prefix, with the original position available at all times.
export function DecisionLine({Chess,fen,moves,shown,onSelect}){
 const h=React.createElement;
 const steps=lineSteps(Chess,fen,moves);
 if(!steps.length)return null;
 return h('div',{className:'decision-line',role:'group','aria-label':'הדגמת הקו'},
   h('button',{'aria-pressed':fen===shown,onClick:()=>onSelect(fen,null)},'עמדת מקור'),
   ...steps.map((s,i)=>h('button',{key:i,'aria-pressed':shown===s.fenAfter,onClick:()=>onSelect(s.fenAfter,s)},
     i?'תגובה · ':'המסע שלך · ',h('bdi',{dir:'ltr'},s.san))));
}
