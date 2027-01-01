import {deck} from './endgame-deck.js';
export type Card=typeof deck[number];
export type Log=Record<string,{tries:number,cleared:boolean,due:number}>;
export const groups=[
 ['סיומי רגלים','Pawn races','חשבו מי מגיע ראשון למשבצת ההכתרה.','Count the steps to promotion.'],
 ['צריחים','Rooks','בדקו אם הצריח יכול לחתוך את המלך.','See if your rook can cut off the king.'],
 ['רצים','Bishops','חפשו רגלים בצבע המשבצות של הרץ היריב.','Look for pawns on the enemy bishop’s colour.'],
 ['פרשים','Knights','בדקו אם מזלג יגיע עם שח.','Look for a fork with check.'],
 ['רץ מול פרש','Bishop vs knight','נסו לפתוח אגף שני לרץ.','Try opening a second wing for your bishop.'],
 ['מלכות','Queens','אתרו שח נצחי לפני דחיפת רגלי.','Check for perpetual checks before pushing a pawn.'],
 ['יתרון רגלי','A pawn up','בדקו מה נשאר אחרי החלפת צריחים.','Visualise the position after a rook trade.'],
 ['הגנה בחיסרון','Defence','שמרו על פעילות הצריח כדי לייצר איומים.','Keep your rook active for counterplay.'],
 ['צריח ורץ מול צריח ופרש','Rook and bishop vs rook and knight','בדקו אם הפרש מאיים על הצריח ועל המלך יחד.','Check for a fork of the rook and king.'],
 ['רשתות מט','Mating nets','בדקו מי יכול לחסום את השח.','Find the pieces that can block a check.'],
];
export function nextExercise(log:Log,type:number,now:number,skip?:Card){
  const start=skip?deck.indexOf(skip)+1:0;
  const cards=deck.slice(start).concat(deck.slice(0,start)).filter(c=>(type===-1||c.type===type)&&c!==skip);
  const rank=(c:Card)=>log[c.fen]?.due??now;
  return cards.reduce((a,b)=>rank(b)<rank(a)?b:a);
}
export function resultLog(log:Log,card:Card,success:boolean,assisted:boolean,now:number):Log{
  const before=log[card.fen];
  const clean=success&&!assisted;
  return {...log,[card.fen]:{tries:(before?.tries||0)+1,cleared:clean||!!before?.cleared,
    due:now+60000*(clean?1440:1)}};
}
export function replayGame(Chess:any,card:Card,moves:string[]){
  const g=new Chess(card.fen);
  for(const u of moves){
    if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u)||g.isGameOver()||
      !g.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]}))throw Error('Invalid line');
  }
  return g;
}
export function verdict(g:any,card:Card,plies:number){
  if(g.isCheckmate())return g.turn()!==card.fen.split(' ')[1]?'won':'lost';
  if(g.isDraw())return card.type===7?'held':'draw';
  if(card.type===9&&plies>=3)return 'missed';
  return null;
}
