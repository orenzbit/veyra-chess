// SPDX-License-Identifier: MIT
const styles = `
.vstudy { position:relative; width:100%; aspect-ratio:1; display:grid; grid-template:repeat(8,1fr)/repeat(8,1fr); isolation:isolate; direction:ltr; user-select:none; touch-action:none; overflow:hidden; border-radius:inherit; container-type:inline-size }
.vstudy button.vcell { position:relative; display:block; background:#eedec2; border:0; border-radius:0; box-shadow:none; opacity:1; margin:0; padding:0; min-width:0; min-height:0; width:100%; height:100%; color:#744b30; transform:none; touch-action:none; cursor:default; transition:none }
.vstudy button.vcell[data-dark] { background:#b88962; color:#fff5dc }
.vstudy button.vcell[data-active] { cursor:pointer }
.vstudy .vcell[data-last]::before,.vstudy .vcell[data-selected]::before { content:""; position:absolute; inset:0; background:#fcff4180 }
.vstudy .vcell[data-selected]::before { background:#82c977ab; box-shadow:inset 0 0 0 2px #27794b }
.vstudy .vcell[data-target]::after { content:""; position:absolute; inset:33%; border-radius:50%; background:#16392959 }
.vstudy .vcell[data-target][data-capture]::after { inset:1%; background:none; border:.86cqw solid #15322665 }
.vstudy button.vcell:focus-visible { outline:3px solid #104ba6; outline-offset:-3px; z-index:2 }
.vstudy svg.vpiece { position:absolute; inset:0; width:100%; height:100%; max-width:none; pointer-events:none; -webkit-user-drag:none }
.vstudy .vcell span { position:absolute; font:bold clamp(10px,1.95cqw,15px)/1 system-ui; pointer-events:none }
.vstudy .vcell .vrank { top:3%; left:4% }
.vstudy .vcell .vfile { bottom:3%; right:4% }
.vstudy svg.vmarks { position:absolute; inset:0; width:100%; height:100%; pointer-events:none; z-index:3 }
.vstudy svg.vfloat { width:12.5%; height:12.5%; z-index:5; transform:translate(-50%,-50%) }
.vstudy .vpromo { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; background:#0006; z-index:6; gap:.5cqw }
.vstudy .vpromo button { background:white; color:#161d25; width:16%; aspect-ratio:1; padding:0; min-width:0; font-size:5cqw }
.vstudy .vpromo svg { width:100%; height:100% }
@keyframes vstudy-slide { from { transform:translate(var(--vx),var(--vy)) } to { transform:translate(0,0) } }
@media (prefers-reduced-motion:no-preference) { .vstudy svg.vslide { animation:vstudy-slide 245ms cubic-bezier(.22,.68,.31,1); z-index:2 } }
`;
const files = 'abcdefgh';
const names = { p:'רגלי', k:'מלך', q:'מלכה', b:'רץ', n:'פרש', r:'צריח' };
// Match the original Veyra game and analysis boards for every piece state.
const pieceSprite = '/vendor/cm-chessboard/pieces/standard.svg';
function point(square:string, black:boolean) {
  const x = files.indexOf(square[0]), y = 8-Number(square[1]);
  return black ? [7-x,7-y] : [x,y];
}
function square(x:number,y:number,black:boolean) {
  return files[black ? 7-x : x] + (black ? y+1 : 8-y);
}

export function StudyBoard({Chess,fen,black,onMove,disabled,arrow,wrong,last,animate}:any) {
  const R = (globalThis as any).React;
  // Reset selection and pointer state atomically on position or orientation changes.
  return R.createElement(Position,{key:fen+'-'+Boolean(black),Chess,fen,black,onMove,disabled,arrow,wrong,last,animate});
}

function Position({Chess,fen,black,onMove,disabled,arrow,wrong,last,animate}:any) {
  const {createElement:h,useState,useRef,useMemo,useEffect} = (globalThis as any).React;
  function drawPiece(code:string, props = {}){
    return h('svg',{viewBox:'0 0 40 40','aria-hidden':true,focusable:'false',...props},
      code && h('use',{href:pieceSprite+'#'+code}));
  }
  const [selected,select]=useState('');
  const [floating,float]=useState('');
  const [promo,promote]=useState('');
  const board=useRef(null), gesture=useRef(null), ghost=useRef(null);
  const {pieces,moves,turn}=useMemo(()=>{
    const chess=new Chess(fen);
    const pieces:Record<string,string>={};
    for (const f of files) for(let rank=1;rank<=8;rank++){
      const p=chess.get(f+rank);
      if(p) pieces[f+rank]=p.color+p.type;
    }
    return {pieces,moves:chess.moves({verbose:true}),turn:chess.turn()};
  },[Chess,fen]);
  function cancel(){
    gesture.current=null; float(''); select(''); promote('');
  }
  useEffect(()=>{ if(disabled) cancel(); },[disabled]);
  const destinations=(from:string,to:string)=>moves.filter((m:any)=>m.from===from&&m.to===to);
  function play(from:string,to:string){
    const legal=destinations(from,to);
    if(disabled||promo||!legal.length) return;
    if(legal.some((m:any)=>m.promotion)) {promote(from+to);return;}
    cancel(); onMove(from+to);
  }
  function tap(sq:string){
    if(disabled||promo) return;
    if(destinations(selected,sq).length) play(selected,sq);
    else select(selected!==sq&&pieces[sq]?.[0]===turn?sq:'');
  }
  function down(e:any,sq:string){
    if(disabled||promo||gesture.current||e.button!==0||!e.isPrimary) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current={id:e.pointerId,sq,x:e.clientX,y:e.clientY,prior:selected,drag:false};
    if(pieces[sq]?.[0]===turn) select(sq);
  }
  function move(e:any){
    const g=gesture.current;
    if(!g||e.pointerId!==g.id||disabled||pieces[g.sq]?.[0]!==turn) return;
    if(!g.drag && Math.hypot(e.clientX-g.x,e.clientY-g.y)<4) return;
    const r=board.current.getBoundingClientRect();
    const [x,y]=point(g.sq,black);
    ghost.current.style.left=((x+.5)*r.width/8+e.clientX-g.x)+'px';
    ghost.current.style.top=((y+.5)*r.height/8+e.clientY-g.y)+'px';
    if(!g.drag){g.drag=true;float(g.sq);}
  }
  function up(e:any){
    const g=gesture.current;
    if(!g||g.id!==e.pointerId) return;
    gesture.current=null; float('');
    if(disabled||promo) return;
    const r=board.current.getBoundingClientRect();
    const x=Math.floor((e.clientX-r.left)*8/r.width),y=Math.floor((e.clientY-r.top)*8/r.height);
    if(x<0||x>7||y<0||y>7) {select('');return;}
    const to=square(x,y,black);
    if(to!==g.sq&&pieces[g.sq]?.[0]===turn) play(g.sq,to);
    else if(to===g.sq&&!g.drag){
      if(pieces[to]?.[0]===turn) select(g.prior===to?'':to);
      else tap(to);
    }
  }
  function mark(uci:string,color:string){
    if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return null;
    const [x,y]=point(uci,black),[a,b]=point(uci.slice(2),black);
    const len=Math.hypot(a-x,b-y);
    if(!len) return null;
    return h('path',{fill:color,opacity:.86,transform:`translate(${x+.5} ${y+.5}) rotate(${Math.atan2(b-y,a-x)*180/Math.PI})`,
      d:`M0 -.09 H${len-.43} V-.24 L${len} 0 L${len-.43} .24 V.09 H0Z`});
  }
  const cells=Array.from({length:64},(_,i)=>{
    const x=i%8,y=Math.floor(i/8),sq=square(x,y,black),piece=pieces[sq];
    const target=!!selected&&!!destinations(selected,sq).length;
    const slide=piece&&animate?.slice(2,4)===sq&&/^[a-h][1-8]/.test(animate);
    const [sx,sy]=slide?point(animate,black):[x,y];
    return h('button',{key:sq,type:'button',className:'vcell','data-square':sq,
      'aria-label':sq+(piece?' '+names[piece[1]]+(piece[0]==='w'?' לבן':' שחור'):'')+(target?' יעד חוקי':''),
      'aria-pressed':selected===sq,disabled:!!disabled||!!promo,
      'data-dark':(x+y)%2?true:undefined,'data-active':!disabled&&(piece?.[0]===turn||target)||undefined,
      'data-selected':selected===sq||undefined,'data-capture':piece?true:undefined,'data-target':target||undefined,
      'data-last':last&&(last.slice(0,2)===sq||last.slice(2,4)===sq)?true:undefined,
      onPointerDown:(e:any)=>down(e,sq),onPointerMove:move,onPointerUp:up,
      onPointerCancel:cancel,onLostPointerCapture:(e:any)=>{if(gesture.current?.id===e.pointerId) cancel();},
      onClick:(e:any)=>{if(e.detail===0) tap(sq);},
      onKeyDown:(e:any)=>{
        const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
        if(!delta)return;
        e.preventDefault();
        const a=x+delta[0],b=y+delta[1];
        if(a>=0&&a<8&&b>=0&&b<8)board.current.querySelectorAll('.vcell')[b*8+a].focus();
      }},
      piece&&drawPiece(piece,{className:'vpiece'+(slide?' vslide':''),
        style:{visibility:floating===sq?'hidden':'visible','--vx':(sx-x)*100+'%','--vy':(sy-y)*100+'%'}}),
      x===0&&h('span',{className:'vrank'},sq[1]),y===7&&h('span',{className:'vfile'},sq[0]));
  });
  return h('div',{className:'vstudy',ref:board,role:'group','aria-label':'לוח שחמט',onKeyDown:(e:any)=>{if(e.key==='Escape')cancel();}},
    h('style',null,styles),cells,
    h('svg',{className:'vmarks',viewBox:'0 0 8 8','aria-hidden':true},mark(wrong,'#cc302b'),mark(arrow,'#168440')),
    drawPiece(pieces[floating],{ref:ghost,className:'vpiece vfloat',style:{display:floating?'block':'none'}}),
    promo&&h('div',{className:'vpromo',role:'dialog','aria-label':'בחירת כלי להכתרה'},
      ...['q','r','b','n'].filter(t=>destinations(promo.slice(0,2),promo.slice(2)).some((m:any)=>m.promotion===t))
        .map(t=>h('button',{type:'button',key:t,autoFocus:t==='q','aria-label':names[t],onClick:()=>{if(!disabled){cancel();onMove(promo+t);}}},
          drawPiece(turn+t))),
      h('button',{type:'button','aria-label':'ביטול',onClick:cancel},'×')));
}
