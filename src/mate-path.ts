// Compact exact lookup for the two three-piece lesson families only.
// Distance is the number of strong-side moves against longest resistance.
import {readBoard,attacksFrom} from './coach-explain.js';
export const tableHash={
 q:'ccce628f830c78b869deffe2aada1708de58dd307d4f3ee0e34f1dadc434f985',
 r:'fefa4161b27b783f13a7d21f7b6fe6a00074aa515cf1866d8300ca015958ead5'
};
export const chapters=[
 {piece:'q',side:'w',index:45*4096+38*64+63,title:'הבדל של משבצת',idea:'למלך היריב אין מוצא אם המלכה מגיעה ל־g6, אבל הוא גם לא בשח. מצא משבצת שבה המלכה נותנת שח ומוגנת על ידי המלך.'},
 {piece:'q',side:'w',index:45*4096+37*64+63,title:'להשאיר מוצא אחד',idea:'כדי להימנע מפט, השאר למלך היריב מסע חוקי. נסה להשאיר רק את g8 או רק את h7 ואז לסגור את הטבעת.'},
 {piece:'r',side:'w',index:0,title:'חיתוך עם הצריח',idea:'הצריח סוגר שורה או טור. המלך צריך לכסות את משבצות הבריחה הנותרות. בדוק מתי כדאי לקרב אותו בלי לתת שח.'},
 {piece:'q',side:'b',index:0,title:'אותו רעיון בשחור',idea:'החלפת הצד משנה את הכיוון. חפש גבול למלך הלבן, ואז בדוק שהמלכה לא עומדת לידו ללא הגנה.'},
 {piece:'r',side:'b',index:0,title:'מבחן ההעברה',idea:'צמצם את מרחב המלך הלבן והשלם מט בחמישה מסעים. אחרי כל תגובה, זהה מחדש את משבצות הבריחה.'}
];
const sq=s=>s.charCodeAt(0)-97+8*(Number(s[1])-1);
export function tableIndex(c,piece,side){
 const cells=[...readBoard(c)];
 if(cells.length!==3||c.turn()!==side)return -1;
 const find=(type,own)=>cells.find(([,v])=>v.type===type&&(v.color===side)===own)?.[0];
 const triple=[find('k',true),find(piece,true),find('k',false)];
 if(triple.some(x=>!x))return -1;
 const [a,p,b]=triple.map(sq);
 return a*4096+p*64+b;
}
export function startFen(index:number,piece:string,side:string){
 const rows=[];
 for(let r=7;r>=0;r--){
   let row='';
   for(let f=0;f<8;f++){
    const i=r*8+f;
    const man=i===(index>>12)?'K':i===((index>>6)&63)?piece.toUpperCase():i===(index&63)?'k':'';
    row+=man?(side==='w'?man:man===man.toUpperCase()?man.toLowerCase():man.toUpperCase()):'.';
   }
   rows.push(row.replace(/\.+/g,s=>String(s.length)));
 }
 return rows.join('/')+' '+side+' - - 0 1';
}
export function chooseCard(table:Uint8Array,distance:number,seed:number){
 for(let j=0;j<table.length;j++){
   const i=((seed+j)*7919+32959)%table.length;
   if(table[i]===distance)return i;
 }
 throw Error('No matching card');
}
export function solveStep(Chess,fen,table:Uint8Array,piece:string,uci:string){
 if(!/^[a-h][1-8][a-h][1-8]$/.test(uci)||typeof uci!=='string')throw Error('invalid move');
 const c=new Chess(fen),side=c.turn();
 const remaining=table[tableIndex(c,piece,side)];
 if(!remaining||remaining>5)throw Error('outside table');
 const played=c.move({from:uci.slice(0,2),to:uci.slice(2,4)});
 if(!played)throw Error('illegal move');
 const after=c.fen(), board=readBoard(c);
 const move={from:played.from,to:played.to,san:played.san,uci};
 const options=c.moves({verbose:true});
 if(!options.length){
   const mate=c.isCheckmate();
   return {kind:mate?'mate':'stalemate',after,fen:after,move,reply:null,
     explanation:mate?played.san+' נותן שח. למלך אין משבצת בטוחה והוא לא יכול ללכוד את הכלי התוקף.':
       played.san+' מונע כל מסע חוקי, אבל המלך אינו בשח. זה פט והתוצאה תיקו.'};
 }
 let longest=-1,reply=null;
 for(const r of options){
   c.move({from:r.from,to:r.to});
   const depth=r.captured?7:table[tableIndex(c,piece,side)]||6;
   if(depth>longest){longest=depth;reply={from:r.from,to:r.to,san:r.san,fen:c.fen(),uci:r.from+r.to};}
   c.undo();
 }
 const exact=longest===remaining-1;
 const who=played.piece==='k'?'המלך':piece==='r'?'הצריח':'המלכה';
 const covers=attacksFrom(board,move.to).filter(s=>Math.max(Math.abs(s.charCodeAt(0)-reply.from.charCodeAt(0)),Math.abs(+s[1]-reply.from[1]))===1);
 const why=covers.length?who+' ב־'+move.to+' שולט במשבצות '+covers.join(', ')+'. ':who+' עבר ל־'+move.to+'. ';
 const explanation=longest===7?reply.san+' לוכד את הכלי האחרון. מלך מול מלך הוא תיקו.':
   why+(options.length===1?'התגובה החוקית היחידה היא ':'אחת ההגנות הארוכות היא ')+reply.san+'. '+
   (longest===6?'כעת אין מט כפוי בחמישה מסעים.':(exact?'נשאר מט ב־':'כעת נדרש מט ב־')+longest+'.');
 return {kind:exact?'progress':longest===7?'draw':'longer',after,fen:reply.fen,move,reply,explanation};
}
export function shortestMove(Chess,fen,table,piece){
 for(const m of new Chess(fen).moves({verbose:true})){
   const result=solveStep(Chess,fen,table,piece,m.from+m.to);
   if(['mate','progress'].includes(result.kind))return result;
 }
 throw Error('no continuation');
}
