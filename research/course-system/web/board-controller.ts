// Copied unchanged from src/board-controller.ts on main (PR 215), the site's standard for every board.
// Reconcile a position after cm-chessboard commits the accepted input. Effects
// return this cleanup so superseded positions and unmounted hosts do no work.
export function syncBoardPosition(board: any, fen: string, animate: boolean, orientation?: string) {
  let cancelled = false;
  queueMicrotask(() => {
    if (cancelled || !board?.view || !fen) return;
    void board.setPosition(fen, animate);
    if (orientation && (board.boardTurning || board.getOrientation() !== orientation)) {
      void board.setOrientation(orientation, false);
    }
  });
  return () => { cancelled = true; };
}

export function destinations(Chess:any,fen:string,from:string) {
  const result=new Map<string,boolean>();
  if(!/^[a-h][1-8]$/.test(from))return result;
  try {
    // Standalone diagrams without turn metadata allow either side to explore.
    // Never infer castling or en passant rights on such diagrams.
    const placementOnly=fen && !fen.includes(' ');
    const game=new Chess(placementOnly?fen+' w - - 0 1':fen);
    if(placementOnly&&game.get(from)?.color==='b')game.load(fen+' b - - 0 1');
    if(game.get(from)?.color!==game.turn())return result;
    for(const m of game.moves({verbose:true,square:from})){
      if(m.from===from)result.set(m.to,!!(m.captured||game.get(m.to)||m.flags?.includes('e')));
    }
  }catch{/* Incomplete or concealed diagrams have no legal position to explore. */}
  return result;
}

// One adapter for every cm-chessboard in the app, including dynamically loaded
// views. Keep full rule state even when the visible piece placement is identical.
export function managedBoard(Base:any) {
  return class BoardController extends Base {
    private fen:string;
    private selected='';
    private dots:SVGCircleElement[]=[];
    private disposed=false;
    private requestedSide:string;
    constructor(host:HTMLElement,props:any={}){
      super(host,props);
      this.fen=props.position||this.getPosition();
      const points=this.state.extensionPoints;
      const on=(name:string,fn:Function)=>(points[name] ||= []).push(fn);
      on('moveInput',(event:any)=>{
        this.clearTargets();
        if(event.type==='moveInputStarted'&&event.moveInputCallbackResult)this.select(event.squareFrom);
      });
      for(const type of ['positionChanged','boardChanged','moveInputToggled'])on(type,()=>this.clearTargets());
      on('afterRedrawBoard',()=>{if(this.selected)this.select(this.selected)});
      host.addEventListener('click',this.inspect);
    }
    private clearTargets(){
      this.selected='';
      for(const circle of this.dots)circle.remove();
      this.dots=[];
    }
    private inspect=(event:MouseEvent)=>{
      if(this.state.inputEnabled()||this.context.classList.contains('blindfold-board'))return;
      const square=(event.target as Element)?.closest('[data-square]')?.getAttribute('data-square');
      if(!square||square===this.selected)this.clearTargets();
      else this.select(square);
    };
    private select(square:string){
      this.clearTargets();
      this.selected=square;
      queueMicrotask(()=>{
        if(this.disposed||this.selected!==square||!this.view)return;
        const view=this.view,group=view.markersTopLayer;
        // Existing opening extensions draw synchronously. Never stack markers.
        if(!group||group.querySelector('circle[fill="#16392959"],circle[stroke="#15322665"]'))return;
        const radius=Math.min(view.squareWidth,view.squareHeight);
        for(const [to,capture] of destinations(window.ChessLib.Chess,this.fen,square)){
          const pt=view.squareToPoint(to);
          const dot=document.createElementNS('http://www.w3.org/2000/svg','circle');
          dot.dataset.destination=to;
          dot.dataset.kind=capture?'capture':'move';
          dot.setAttribute('pointer-events','none');
          dot.setAttribute('cx',String(pt.x+view.squareWidth/2));
          dot.setAttribute('cy',String(pt.y+view.squareHeight/2));
          dot.setAttribute('r',String(radius*(capture ? .456 : .17)));
          dot.setAttribute('fill',capture?'none':'#16392959');
          if(capture){
            dot.setAttribute('stroke','#15322665');
            dot.setAttribute('stroke-width',String(radius*.069));
          }
          group.appendChild(dot);
          this.dots.push(dot);
        }
      });
    }
    enableMoveInput(listener:any,color?:string){
      return super.enableMoveInput((event:any)=>{
        // Legacy roots otherwise commit intermediate positions between state setters.
        const batch=(window as any).ReactDOM?.unstable_batchedUpdates;
        if(!batch)return listener(event);
        let answer;
        batch(()=>{answer=listener(event)});
        return answer;
      },color);
    }
    setPosition(fen:string,animate=false){
      if(this.disposed)return Promise.resolve();
      if(this.fen!==fen)this.clearTargets();
      this.fen=fen;
      // Consumers may await a same-position write as a barrier after a drop.
      if(!this.positionAnimationsQueue.workingOnPromise&&this.getPosition().split(' ')[0]===fen.split(' ')[0])return Promise.resolve();
      return super.setPosition(fen,animate);
    }
    async setOrientation(side:string,animate=false){
      this.requestedSide=side;
      if(this.disposed||this.boardTurning||this.getOrientation()===side)return;
      this.clearTargets();
      await super.setOrientation(side,animate);
      if(!this.disposed&&this.requestedSide!==side)await this.setOrientation(this.requestedSide,false);
    }
    destroy(){
      if(this.disposed)return;
      this.disposed=true;
      this.clearTargets();
      this.context.removeEventListener('click',this.inspect);
      return super.destroy();
    }
  };
}
