import {PuzzleBoard} from './puzzle/board-view.js';
import {Owl} from './owl.js';
import {deck} from './endgame-deck.js';
import {groups,nextExercise,resultLog,replayGame,verdict,type Log,type Card} from './endgame-practice.js';
const {createElement:h,useState,useEffect,useMemo,useRef}=React;
const Chess=window.ChessLib.Chess;
function read(key:string):Log{
  try{
    const saved=JSON.parse(localStorage.getItem(key)||'{}');
    return Object.fromEntries(deck.flatMap(({fen})=>{
      const entry=saved?.[fen];
      return entry&&typeof entry.cleared==='boolean'&&Number.isSafeInteger(entry.tries)&&Number.isSafeInteger(entry.due)?[[fen,entry]]:[];
    }));
  }catch{return {}}
}
function start(card:Card){
  return {card,line:[] as string[],hint:0,assisted:false,error:false,retry:0};
}
export function EndgameLab({owner,en,initial,onExit}:any){
  const t=(he:string,english:string)=>en?english:he;
  const key='veyra.endgame.v1.'+(owner||'guest');
  const [log,save]=useState(()=>read(key));
  const [session,set]=useState(()=>start(nextExercise(log,initial,Date.now())));
  const [temporary,warn]=useState(false);
  const [type,filter]=useState(initial);
  const {card,line,hint,assisted,error,retry}=session;
  const game=useMemo(()=>replayGame(Chess,card,line),[card,line]);
  const fen=game.fen(),side=card.fen.split(' ')[1],outcome=verdict(game,card,line.length);
  const waiting=!outcome&&game.turn()!==side;
  const lock=useRef(false);
  const group=groups[card.type];
  const list=deck.filter(c=>c.type===type);
  const cleared=list.filter(c=>log[c.fen]?.cleared).length;
  const won=outcome==='won'||outcome==='held';
  const focus=t(group[2],group[3]);
  function record(success:boolean){
    const fresh=read(key);
    const updated=resultLog({...log,...fresh},card,success,assisted,Date.now());
    save(updated);
    try{localStorage.setItem(key,JSON.stringify(updated))}catch{warn(true)}
  }
  useEffect(()=>{
    lock.current=!!outcome||waiting;
    if(outcome)record(won);
  },[card,line]);
  useEffect(()=>{
    if(!waiting||error)return;
    let worker:Worker|undefined,active=true;
    const fail=()=>{if(active)set(s=>({...s,error:true}))};
    const timeout=setTimeout(fail,12000);
    // Let the accepted drop finish before the reply, even on a warm cache.
    const launch=setTimeout(()=>{
      try{
        worker=new Worker(new URL('./endgame-search-worker.js',import.meta.url),{type:'module'});
        worker.onerror=fail;
        worker.onmessage=({data})=>{
          if(!active||data.id!==line.length||data.fen!==fen)return;
          try{
            const next=[...line,data.uci];
            replayGame(Chess,card,next);
            clearTimeout(timeout);
            set(s=>({...s,line:next,hint:0}));
          }catch{fail()}
        };
        worker.postMessage({fen,id:line.length});
      }catch{fail()}
    },250);
    return ()=>{active=false;clearTimeout(launch);clearTimeout(timeout);worker?.terminate()};
  },[fen,waiting,error,retry,card,line]);
  const onMove=(uci:string):'correct'|'illegal'=>{
    if(lock.current||waiting||outcome)return 'illegal';
    try{
      const next=[...line,uci];
      replayGame(Chess,card,next);
      lock.current=true;
      set({...session,line:next,hint:0});
      return 'correct';
    }catch{return 'illegal'}
  };
  function open(next:Card){
    lock.current=false;
    set(start(next));
  }
  const objective=card.type===9?t('מט בשני מסעים','Mate in two'):card.type===7?t('החזיקו תיקו או נצחו','Draw or win'):t('נסו לנצח','Play for a win');
  const prompt=error?t('הניתוח נעצר. אפשר לנסות שוב.','Analysis stopped. Retry the reply.'):
    outcome==='won'?t('מט. ניצחת!','Checkmate. You won!'):
    outcome==='held'?t('ההגנה החזיקה מעמד.','You held the draw.'):
    outcome==='lost'?t('מט ליריב. נסו שוב.','Checkmate against you. Try again.'):
    outcome==='draw'?t('תיקו. נסו שוב לנצח.','Draw. Try again for a win.'):
    outcome==='missed'?t('המלך חמק. נסו שוב בשני מסעים.','The king escaped. Try again in two moves.'):
    waiting?t('Chessy חושב…','Chessy is thinking…'):hint?focus:t('תורך','Your move');
  const button=(text:string,fn:()=>void,primary=false)=>h('button',{type:'button',className:primary?'primary':'',onClick:fn},text);
  return h('section',{className:'lesson-stage','data-endgame-lab':card.type,'data-fen':fen,
    'data-phase':outcome||(error?'error':waiting?'waiting':'play')},
    h(PuzzleBoard,{fen,orientation:side,locked:waiting||!!outcome,onMove,
      animate:!!line.length&&!matchMedia('(prefers-reduced-motion: reduce)').matches,
      label:t('לוח סיומים','Endgames'),arrow:hint===2?card.hint:''}),
    h('aside',{className:'panel lesson-coach',dir:en?'ltr':'rtl'},
      h('select',{className:'endgame-select',value:type,'aria-label':t('סוג סיום','Ending type'),onChange:(e:any)=>{
        const next=Number(e.target.value);filter(next);open(nextExercise(log,next,Date.now()));
      }},...groups.map((g,i)=>h('option',{key:i,value:i},g[en?1:0]))),
      h('strong',null,objective,' · ',side==='w'?t('לבן','White'):t('שחור','Black')),
      h('progress',{value:cleared,max:list.length,'aria-label':t('הצלחה ללא רמז','Solved without hints')}),
      h('small',null,t('ללא רמז','Unaided'),' ',h('bdi',{dir:'ltr'},cleared+'/'+list.length),' · ',card.type===9?
        t('מט מאומת','Verified mate'):t('אימון מעשי מול Chessy','Practical play against Chessy')),
      h('div',{className:'lesson-message',role:'status'},h(Owl,{kind:won?'best':'neutral',lang:en?'en':'he'}),h('strong',null,prompt)),
      h('div',{className:'lesson-actions'},
        error&&button(t('ניסיון חוזר','Retry'),()=>set({...session,error:false,retry:retry+1}),true),
        !outcome&&!line.length&&hint<2&&button(hint?t('הצג מסע','Show move'):t('רמז','Hint'),()=>set({...session,hint:hint+1,assisted:true})),
        button(t('מההתחלה','Restart'),()=>open(card),!!outcome&&!won),
        button(t('עמדה הבאה','Next position'),()=>open(nextExercise(log,type,Date.now(),card)),won),
        button(t('חזרה לספרייה','Back to library'),onExit)),
      temporary&&h('small',{role:'alert'},t('השמירה זמינה במפגש הנוכחי בלבד.','Progress is session-only.'))));
}
