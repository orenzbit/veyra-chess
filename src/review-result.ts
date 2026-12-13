type Side='white'|'black';
const clean=(s?:string)=>String(s||'').trim().toLowerCase();
export function reviewResult(board:any,archive:any,names:string[],manual?:Side){
 const h=board.getHeaders();
 const ids=new Set(names.map(clean).filter(s=>s&&s!=='?'&&s!=='*'));
 const w=ids.has(clean(h.White)),b=ids.has(clean(h.Black));
 const recorded:Side|undefined=['white','black'].includes(archive?.playerColor)?archive.playerColor:undefined;
 const side=recorded||manual||(w===b?undefined:w?'white':'black');
 const mate=board.isCheckmate();
 const drawBoard=board.isStalemate()||board.isInsufficientMaterial();
 let winner:Side|undefined;
 let draw=false;
 if(mate)winner=board.turn()==='w'?'black':'white';
 else if(drawBoard||h.Result==='1/2-1/2')draw=true;
 else if(h.Result==='1-0'||h.Result==='0-1')winner=h.Result==='1-0'?'white':'black';
 else if(recorded&&['win','loss'].includes(archive.result))winner=archive.result==='win'?recorded:recorded==='white'?'black':'white';
 else draw=archive?.result==='draw';
 const kind=draw?'draw':winner?(side?(side===winner?'win':'loss'):'neutral'):null;
 const title=draw?'תיקו':kind==='win'?'ניצחת':kind==='loss'?'הפסדת':winner==='white'?'לבן ניצח':winner?'שחור ניצח':'';
 return {side,kind,mate,drawBoard,title:title+(mate?' במט':board.isStalemate()?' בפאט':'')};
}
