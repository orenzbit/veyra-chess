import {readBoard,attacksFrom,attackersOf} from './coach-explain.js';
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
// Expand existing leaves in place so route ordering and source prefixes are preserved.
const extensions=new Map<string,string>([
 ['Be3 e6','Be3 e6 f3 b5 Qd2 Nbd7 O-O-O Bb7 g4 h6'],
 ['Bg5 e6 f4 Nbd7','Bg5 e6 f4 Nbd7 Qf3 Qc7 O-O-O b5 Bd3 Bb7'],
 ['Bg5 e6 f4 Be7 Qf3 h6 Bh4 Qc7','Bg5 e6 f4 Be7 Qf3 h6 Bh4 Qc7 O-O-O Nbd7'],
 ['Bg5 e6 f4 Be7 Qf3 h6 Bh4 g5','Bg5 e6 f4 Be7 Qf3 h6 Bh4 g5 fxg5 Nfd7'],
 ['Be2 e5 Nb3 Be7 O-O Be6','Be2 e5 Nb3 Be7 O-O Be6 Be3 O-O Qd2 Nbd7'],
 ['Bg5 e6 f4 Nc6','Bg5 e6 f4 Nc6 Nxc6 bxc6 e5 dxe5 Qxd8+ Kxd8'],
 ['Be2 e6 O-O Nbd7','Be2 e6 O-O Nbd7 f4 Qc7 Kh1 Be7 a4 O-O'],
 ['Bg5 e6 f4 b5 e5 dxe5 fxe5 Qc7 Qe2','Bg5 e6 f4 b5 e5 dxe5 fxe5 Qc7 Qe2 Nfd7'],
 ['f4 e6 Be2 Qc7 O-O Nc6','f4 e6 Be2 Qc7 O-O Nc6 Be3 Be7 Kh1 O-O'],
]);
const transfer=new Map<string,string>([
 ['Bg5 Nbd7 Bc4 Qa5 Qd2 e6 O-O-O b5 Bb3 Bb7 Rhe1 Nc5 e5','הרגלי ב־e5 תוקף את הפרש ב־f6. איזה רגלי שחור יכול ללכוד אותו?'],
 ['Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7 g4 b5 g5 b4','הרגלים ב־g5 וב־b4 תוקפים פרשים בשני האגפים. איזה פרש יכול לזוז עם איום משלו?'],
 ['Bg5 e6 f4 Be7 Qf3 Qc7 O-O-O Nbd7 g4 b5 Bxf6 Nxf6 g5 Nd7','אחרי חילוף הרץ בפרש, הרגלי ב־g5 דחק את הפרש השני ל־d7. אילו משבצות זמינות לו עכשיו?'],
 ['Bg5 e6 f4 Qb6 Qd2 Qxb2 Rb1 Qa3 e5 dxe5 fxe5 Nfd7','המלכה השחורה לקחה ב־b2 והגיעה ל־a3. איך אפשר לנצל את הזמן שבו היא רחוקה מהמלך?'],
 ['Be2 e5 Nb3 Be7 O-O O-O Be3 Be6 Qd2 Nbd7 Rad1 Rc8','שני המלכים הצריחו קצר. איזה כלי של לבן יכול לערער על השליטה של הצריח השחור בטור c?'],
 ['Bc4 e6 Bb3 b5 O-O Be7 Qf3 Qc7 Qg3 O-O','הלבן ריכז רץ ב־b3 ומלכה ב־g3. איזה רגלי ליד המלך השחור נמצא על אלכסון הרץ?'],
 ['f4 e5 Nf3 Nbd7 Bd3 Be7 O-O O-O Kh1 b5','המלך הלבן זז ל־h1 והשחור התקדם ל־b5. מה יקרה לפרש ב־c3 אם הרגלי ימשיך ל־b4?'],
 ['h3 e5 Nde2 Be7 g4 O-O Bg2 b5 O-O Bb7','ההתקדמות ל־g4 פינתה את g2 לרץ. איזה רגלי חוסם את האלכסון שלו לכיוון d5?'],
 ['g3 e5 Nde2 Be7 Bg2 O-O O-O b5 h3 Bb7','הרצים ב־b7 וב־g2 פועלים על אותו אלכסון. אילו כלים מפרידים ביניהם?'],
 ['Rg1 e5 Nb3 Be6 g4 d5 exd5 Nxd5 Nxd5 Bxd5','הפריצה ב־d5 הובילה לחילופי פרשים. מה תוקף הרץ השחור מ־d5 עכשיו?'],
 ['g4 Nxg4 Be2 Nf6 Be3 e6 Qd2 Be7 O-O-O O-O','לבן ויתר על רגלי g והצריח ארוך. איזה צריח יכול להגיע לטור g במהלך אחד?'],
 ['f3 e5 Nb3 Be6 Be3 Be7 Qd2 O-O O-O-O Nbd7','הלבן הכין הצרחה ארוכה עם f3 ופיתוח הרץ. איזה אגף מתאים לקידום רגלים מול המלך השחור?'],
 ['Be3 Ng4 Bg5 h6 Bh4 g5 Bg3 Bg7 Be2 Ne5','הפרש הגיע ל־e5 והרגלי השחור ב־g5. איך השפיע המרדף אחרי הרץ על המחסה של המלך השחור?'],
 ['Be3 e6 f3 b5 Qd2 Nbd7 O-O-O Bb7 g4 h6','הרץ ב־b7 והפרש ב־f6 לוחצים על e4. אילו כלים לבנים מגינים על הרגלי?'],
 ['Bg5 e6 f4 Nbd7 Qf3 Qc7 O-O-O b5 Bd3 Bb7','הרץ ב־b7 מכוון למרכז. איזה כלי נוסף תוקף את הרגלי ב־e4?'],
 ['Bg5 e6 f4 Be7 Qf3 h6 Bh4 Qc7 O-O-O Nbd7','הרץ ב־h4 מביט אל הפרש ב־f6. איזו הגנה העניק לו הפרש שהגיע ל־d7?'],
 ['Bg5 e6 f4 Be7 Qf3 h6 Bh4 g5 fxg5 Nfd7','אחרי הלכידה ב־g5 הפרש נסוג ל־d7. מי יכול ללכוד כעת את הרגלי הלבן ב־g5?'],
 ['Be2 e5 Nb3 Be7 O-O Be6 Be3 O-O Qd2 Nbd7','המלכה עזבה את d1 ושני הצריחים מחוברים. איזה מהם יכול לעבור לטור d?'],
 ['Bg5 e6 f4 Nc6 Nxc6 bxc6 e5 dxe5 Qxd8+ Kxd8','המלכות הוחלפו והמלך השחור זז ל־d8. איזה צד עדיין יכול להצריח?'],
 ['Be2 e6 O-O Nbd7 f4 Qc7 Kh1 Be7 a4 O-O','הרגלי ב־a4 שולט ב־b5. איך הוא משפיע על ניסיון התרחבות של שחור באגף המלכה?'],
 ['Bg5 e6 f4 b5 e5 dxe5 fxe5 Qc7 Qe2 Nfd7','הפרש נסוג ל־d7 אחרי דחיפת e5. כמה כלים שחורים תוקפים עכשיו את הרגלי ב־e5?'],
 ['f4 e6 Be2 Qc7 O-O Nc6 Be3 Be7 Kh1 O-O','שני המלכים הצריחו קצר. אילו פרשים שחורים מפעילים לחץ על המרכז הלבן?'],
]);
export function transferQuestion(san:string[]){
 return san.slice(0,10).join(' ')===NAJDORF?transfer.get(san.slice(10).join(' ')):undefined;
}
export type Route={name:string,san:string[],source:'repertoire'|'veyra',engineStart?:number};
export function branches(op:LearnOpening,line:LearnLine,practice:Record<string,string>={}):Route[]{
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
 return [...unique].filter(([k])=>leaves.has(k)).map(([key,r])=>{
   const longer=key.startsWith(NAJDORF+' ')?extensions.get(key.slice(NAJDORF.length+1)):null;
   if(longer)return {...r,san:(NAJDORF+' '+longer).split(' '),source:'veyra' as const};
   if(transferQuestion(r.san)||!practice[key])return r;
   return {...r,engineStart:r.san.length,san:r.san.concat(practice[key].split(' '))};
 });
}
export function replay(Chess,sans:string[]){
 const c=new Chess();
 return sans.map((san,i)=>{
   return replayStep(c,san,i);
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
 const before=readBoard(new Chess(step.fen));
 const oldAttacks=attacksFrom(before,from);
 const opened=[...board].find(([sq,p])=>sq!==to&&p.color===color&&['b','r','q'].includes(p.type)&&
   before.get(sq)?.type===p.type&&attacksFrom(before,sq).includes(from)&&
   attacksFrom(board,sq).some(t=>t!==from&&!attacksFrom(before,sq).includes(t)));
 const action=san.endsWith('#')?'לתת מט':san.endsWith('+')?'לתת שח':captured?'ללכוד את ה'+pieces[captured]+' ב־'+(board.get(to)?.type==='p'&&new Chess(step.fen).get(to)==null?to[0]+from[1]:to):
   san.startsWith('O-')?'להצריח':target?'לתקוף את ה'+pieces[board.get(target).type]+' ב־'+target:
   center?'לשלוט ב־'+center:support?'לתמוך בכלי ב־'+support:'להגיע ל־'+to;
 let reason='ה'+pieces[piece]+(piece==='q'?' עוברת מ־':' עובר מ־')+from+' ל־'+to+' כדי '+action+'.';
 if(captured&&piece==='p'&&board.get(to)?.type==='p'){
   const sameFile=[...board].find(([sq,p])=>sq!==to&&sq[0]===to[0]&&p.type==='p'&&p.color===color);
   const guards=attacks.filter(s=>board.get(s)?.color===color);
   const fileEmpty=![...board].some(([sq,p])=>sq[0]===from[0]&&p.type==='p'&&p.color===color);
   if(sameFile)reason+=' כעת יש שני רגלים באותו טור, ב־'+sameFile[0]+' וב־'+to+'.';
   else if(guards.length)reason+=' כעת הרגלי תומך ב'+pieces[board.get(guards[0]).type]+' ב־'+guards[0]+'.';
   else if(fileEmpty)reason+=' בטור '+from[0]+' כבר אין רגלי '+(color==='w'?'לבן':'שחור')+'.';
 }else if(opened){
   const [sq,p]=opened;
   const was=attacksFrom(before,sq);
   const reached=attacksFrom(board,sq).filter(t=>!was.includes(t)&&!board.has(t));
   reason+=' התפנתה הדרך ל'+pieces[p.type]+' מ־'+sq+' עד '+(reached.at(-1)||from)+'.';
 }else if(captured&&target&&board.get(target).type!=='k'){
   reason+=' משם יש לחץ גם על ה'+pieces[board.get(target).type]+' ב־'+target+'.';
 }else if(target&&!oldAttacks.includes(target)){
   const guards=attackersOf(board,target,board.get(target).color);
   if(guards.length&&board.get(target).type!=='k')reason+=' על המשבצת מגינים מ־'+guards.join(', ')+'.';
 }else if(!target&&support&&center&&support!==center){
   reason+=' המסע גם תומך ב'+pieces[board.get(support).type]+' ב־'+support+'.';
 }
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

// A post-line exercise grounded in this exact position. Only legal replies count.
export function transferTask(Chess,steps:Step[]){
 const c=new Chess(steps.at(-1).after);
 const last=steps.at(-1);
 const moves=c.moves({verbose:true});
 if(!moves.length||c.isDraw()){
   return {terminal:true,question:c.isCheckmate()?'הקו הסתיים במט. אילו משבצות מילוט חסומות?':'הקו הסתיים בתיקו. מה השתנה במסע האחרון?'};
 }
 const side=c.turn()==='w'?'לבן':'שחור';
 const capture=moves.filter(m=>m.captured&&m.to===last.to);
 const checks=moves.filter(m=>/[+#]$/.test(m.san));
 const center=moves.filter(m=>['d4','d5','e4','e5'].includes(m.to));
 const [candidates,goal]=c.isCheck()?[moves,'לצאת מהשח']:
   capture.length?[capture,'ללכוד את ה'+pieces[c.get(last.to).type]+' ב־'+last.to]:
   checks.length?[checks,'לתת שח']:
   center.length?[center.filter(m=>m.to===center[0].to),'להגיע למרכז ב־'+center[0].to]:
   [moves.filter(m=>m.from===moves[0].from),'להזיז את ה'+pieces[moves[0].piece]+' מ־'+moves[0].from];
 const uci=m=>m.from+m.to+(m.promotion||'');
 return {terminal:false,question:side+' לשחק. איך אפשר '+goal+'?',accepted:candidates.map(uci),
   sample:replayStep(c,candidates[0].san)};
}
export function replayStep(c,san:string,i=0){
 const fen=c.fen(),m=c.move(san);
 if(!m||m.san!==san)throw Error('Invalid repertoire ply '+(i+1)+' '+san);
 return {san,fen,after:c.fen(),from:m.from,to:m.to,piece:m.piece,color:m.color,captured:m.captured,
   uci:m.from+m.to+(m.promotion||'')};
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
