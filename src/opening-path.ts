import {readBoard,attacksFrom} from './coach-explain.js';
import {sansOf, type LearnLine, type LearnOpening} from './opening-divergence.js';

export const NAJDORF='e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6';
// Authored study routes. SAN is checked against the position before it can be shown.
const continuations=[
 'Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7 g4 b5 g5 b4',
 'Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7 g4 b5 Bxf6 Nxf6 g5 Nd7',
 'Bg5 e6 f4 Qb6 Qd2 Qxb2 Rb1 Qa3 e5 dxe5 fxe5 Nfd7',
 'Be2 e5 Nb3 Be7 O-O O-O Be3 Be6 Qd2 Nbd7 Rad1 Rc8',
 'Bc4 e6 Bb3 b5 O-O Be7 Qf3 Qc7 Qg3 O-O',
 'f4 e5 Nf3 Nbd7 Bd3 Be7 O-O O-O Kh1 b5',
 'h3 e5 Nde2 Be7 g4 O-O Bg2 b5 O-O Bb7',
 'g3 e5 Nde2 Be7 Bg2 O-O O-O b5 h3 Bb7',
 'Rg1 e5 Nb3 Be6 g4 d5 exd5 Nxd5 Nxd5 Bxd5',
 'g4 Nxg4 Be2 Nf6 Be3 e6 Qd2 Be7 O-O-O O-O',
 'f3 e5 Nb3 Be6 Be3 Be7 Qd2 O-O O-O-O Nbd7',
 'Be3 Ng4 Bg5 h6 Bh4 g5 Bg3 Bg7 Be2 Ne5'
];
export type Route={name:string,san:string[],source:'repertoire'|'veyra'};
export function branches(op:LearnOpening,line:LearnLine):Route[]{
 const prefix=sansOf(line).join(' ');
 const pool:Route[]=op.lines.map(l=>({name:l.name||l.id,san:sansOf(l),source:'repertoire'}));
 if(op.id==='sicilian')for(const extra of [...continuations].reverse())pool.unshift({
   name:'Najdorf · '+extra.split(' ').slice(0,4).join(' '),san:(NAJDORF+' '+extra).split(' '),source:'veyra'
 });
 const unique=new Map<string,Route>();
 for(const r of pool){
   const key=r.san.join(' ');
   if(key===prefix||key.startsWith(prefix+' '))unique.set(key,r);
 }
 // Keep the longest continuation on each fork, never select by game frequency.
 const ordered=[...unique.keys()].sort();
 const leaves=new Set(ordered.filter((key,i)=>!ordered[i+1]?.startsWith(key+' ')));
 return [...unique].filter(([k])=>leaves.has(k)).map(([,r])=>r);
}
export function replay(Chess,sans:string[]){
 const c=new Chess();
 return sans.map((san,i)=>{
   const fen=c.fen(),m=c.move(san);
   if(!m||m.san!==san)throw Error('Invalid repertoire ply '+(i+1)+' '+san);
   return {san,fen,after:c.fen(),from:m.from,to:m.to,piece:m.piece,color:m.color,captured:m.captured,
    uci:m.from+m.to+(m.promotion||'')};
 });
}
export type Step=ReturnType<typeof replay>[number];
const pieces={p:'רגלי',b:'רץ',q:'מלכה',r:'צריח',k:'מלך',n:'פרש'};
const plans={
 Be3:'הרץ מתפתח ומשאיר את d2 פנויה למלכה בדרך להצרחה ארוכה.',
 Bg5:'הרץ מפעיל לחץ על הפרש ב־f6 שמאיים על e4.',
 Be2:'הרץ מפנה את f1 להצרחה קצרה ומגן על g4.',
 Bc4:'הרץ מכוון אל f7 דרך האלכסון הארוך מ־c4.',
 f4:'הרגלי תומך בדחיפה e5, שתתקוף את הפרש ב־f6.',
 f3:'הרגלי מגן על e4 ומונע כניסה חופשית של הפרש ל־g4.',
 g3:'הרגלי מפנה את g2 לפיתוח הרץ באלכסון לכיוון מרכז הלוח.',
 h3:'הרגלי שולט ב־g4 ויכול לתמוך בקידום רגלי g.',
 Rg1:'הצריח תומך ברגלי g, במחיר ויתור על הצרחה קצרה.',
 g4:'הלבן מציע רגלי כדי לפנות את טור g אם הפרש ילכוד אותו.'
};
export function guidance(Chess,step:Step,najdorf:boolean,ply:number){
 const {san,from,to,piece,captured,color}=step;
 const board=readBoard(new Chess(step.after)), attacks=attacksFrom(board,to);
 const value={p:1,n:3,b:3,r:5,q:9,k:10};
 const target=attacks.filter(s=>board.has(s)&&board.get(s).color!==color)
   .sort((a,b)=>value[board.get(b).type]-value[board.get(a).type])[0];
 const support=attacks.find(s=>board.has(s)&&board.get(s).color===color&&board.get(s).type!=='k');
 const center=attacks.find(s=>['e4','d4','e5','d5'].includes(s));
 const action=san.endsWith('#')?'לתת מט':san.endsWith('+')?'לתת שח':captured?'ללכוד את ה'+pieces[captured]+' ב־'+(board.get(to)?.type==='p'&&new Chess(step.fen).get(to)==null?to[0]+from[1]:to):
   san.startsWith('O-')?'להצריח':target?'לתקוף את ה'+pieces[board.get(target).type]+' ב־'+target:
   center?'לשלוט ב־'+center:support?'לתמוך בכלי ב־'+support:'להגיע ל־'+to;
 let reason='ה'+pieces[piece]+' עובר מ־'+from+' ל־'+to+' כדי '+action+'.';
 if(san.startsWith('O-'))reason='המלך והצריח זזים יחד. המלך מגיע ל־'+to+' והצריח ל־'+(to[0]==='g'?'f':'d')+to[1]+'.';
 if(najdorf){
   if(ply===9)reason='הרגלי ב־a6 סוגר את b5 בפני כניסה חופשית של פרש ותומך בקידום b5.';
   if(ply===10)reason=plans[san]||reason;
   if(ply===11&&san==='Ng4')reason='הפרש תוקף את הרץ ב־e3. אם הרץ ייסוג, הלבן יצטרך להשקיע מסע נוסף באותו כלי.';
   if(ply===11&&san==='e5')reason='הרגלי תוקף את הפרש ב־d4 ומרוויח מרחב. בתמורה, רגלי e כבר לא יוכל לשלוט ב־d5.';
   if(ply===11&&san==='e6')reason='הרגלי שולט ב־d5 ופותח לרץ מ־f8 את הדרך ל־e7.';
   if(ply===13&&san==='Qb6')reason='המלכה תוקפת את b2 ומוסיפה לחץ על הפרש ב־d4 לאורך האלכסון.';
   if(san==='b5'&&color==='b'&&board.get('a6')?.type==='p')reason='הרגלי מ־a6 תומך בהתקדמות באגף המלכה. הרגלי ב־b5 שולט כעת ב־c4.';
 }
 const task=captured&&!san.endsWith('+')&&!san.endsWith('#')?'ללכוד את ה'+pieces[captured]:
   action==='להגיע ל־'+to?(attacks.length?'לשלוט ב־'+attacks[0]:'לשנות את מיקום הכלי'):action;
 const question=najdorf&&ply===11&&san==='e5'?'איך אפשר לתקוף את הפרש ב־d4 בעזרת רגלי ולתפוס מקום במרכז?':
   najdorf&&ply===11&&san==='Ng4'?'איך אפשר לאלץ את הרץ ב־e3 לקבל החלטה?':
   najdorf&&ply===10&&san==='Be3'?'איך תפתח את הרץ ותשאיר את d2 פנויה למלכה?':
   'איך אפשר '+task+' בקו הזה?';
 return {question,reason,hints:[
   'חפש איך להשתמש ב'+pieces[piece]+' מ־'+from+' כדי '+task+'.',
   'נסה '+san+' ('+from+' → '+to+').']};
}

export function replies(Chess,fen:string,sample:any){
 if(sample?.schema!==1||sample?.games!==949)return null;
 const counts=sample.positions?.[fen.split(' ').slice(0,4).join(' ')];
 if(!counts)return null;
 const moves=Object.entries<number>(counts).sort((a,b)=>b[1]-a[1]);
 const total=moves.reduce((n,[,v])=>n+v,0);
 if(total<5||total>sample.games||!moves.every(([san,n])=>Number.isSafeInteger(n)&&n>0&&new Chess(fen).move(san,{sloppy:true})?.san===san))return null;
 return {moves,total};
}
