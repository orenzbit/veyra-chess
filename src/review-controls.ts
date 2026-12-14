import type { BoardArrow } from './board-arrows.js';
export const colors={best:'#25c477',threat:'#ef4444',played:'#388cff'};
type Role=keyof typeof colors;
export function reviewMarks(Chess:any, played:string, best:string, reply:string, fen:string, mode:string, line:any, step:number, own:boolean){
 const marks:BoardArrow[]=[];
 function add(u:string,role:Role){
   if(!u || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(u))return;
   marks.push({from:u.slice(0,2),to:u.slice(2,4),who:role==='threat'?'opp':'me',role});
 }
 function threat(u:string){
   if(!u)return;
   try{
     const move=new Chess(fen).move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]});
     if(move && (move.captured||/[+#]/.test(move.san)))add(u,'threat');
   }catch{/* Ignore stale or illegal engine results. */}
 }
 if(!line){
   if(mode==='best'&&best)add(best,'best');
   else {
     add(played,played===best?'best':'played');
     if(mode==='threat')threat(reply);
   }
 }else{
   const next=line.steps[step];
   if(own && step<=1)add(played,played===best?'best':'played');
   if(next && !(own && step===0)){
     if(next.color===line.mover)add(next.uci,'best');
     else threat(next.uci);
   }
 }
 return marks;
}
export function ReviewArrowLegend({hidden,toggle}:any){
 const h=React.createElement;
 const labels={best:'המהלך הטוב ביותר',threat:'איום',played:'המהלך ששוחק'};
 return h('div',{className:'review-key',dir:'rtl','aria-label':'מקרא חצים'},
   Object.keys(colors).map(k=>h('button',{key:k,type:'button','data-role':k,'aria-pressed':!hidden.includes(k),onClick:()=>toggle(k)},
   h('span',{style:{color:colors[k]},'aria-hidden':true},'↗'),labels[k])));
}
