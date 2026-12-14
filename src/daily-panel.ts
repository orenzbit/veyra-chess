import { dailyPicks, yesterday } from './daily-picks.js';
import { analyzeGameMoves, computeReviewSummary } from './review-metrics.js';
import type { ArchivedGame } from './game-archive.js';

const h = React.createElement;
type Report = { game: ArchivedGame; moves: any[]; summary: ReturnType<typeof computeReviewSummary>; accuracy: number; fen: string; ply: number };
const cache = new WeakMap<ArchivedGame,Report>();

export async function dailyReport(game: ArchivedGame, Chess: any, analyzePosition: any, openingLines: Set<string>, cancelled: ()=>boolean) {
  const c = new Chess();
  c.loadPgn(game.pgn,{sloppy:true});
  const history = c.history({verbose:true});
  if(history.length<2 || (history[0].before && history[0].before!==new Chess().fen())) throw Error('Unsupported game');
  const moves = await analyzeGameMoves(history,{Chess,analyzePosition,openingLines,beforeMove:()=>{
    if(cancelled()) throw Error('Stopped');
  }});
  const summary = computeReviewSummary(moves);
  const white = game.playerColor==='white';
  const accuracy = white ? summary.whiteAcc : summary.blackAcc;
  if (!Number.isFinite(accuracy)) throw Error('Missing accuracy');
  const priority = ['brilliant','great','best','excellent','good'];
  const mine = moves.filter(m=>m.index%2===(white?0:1));
  const ply = priority.map(k=>mine.find(m=>m.classification===k)).find(Boolean)?.index ?? mine[0].index;
  const board = new Chess();
  for(const m of history.slice(0,ply+1)) board.move({from:m.from,to:m.to,promotion:m.promotion});
  return { game, moves, summary, accuracy, fen:board.fen(), ply };
}

function MiniBoard({report}: {report: Report}) {
  const ref = React.useRef(null);
  React.useEffect(()=>{
    const {Chessboard,COLOR,BORDER_TYPE}=(window as any).ChessBoardLib;
    const board=new Chessboard(ref.current,{position:report.fen,orientation:COLOR[report.game.playerColor],
      responsive:true,assetsUrl:'/vendor/cm-chessboard/',style:{borderType:BORDER_TYPE.none,cssClass:'default',pieces:{file:'pieces/standard.svg'}}});
    return ()=>board.destroy();
  },[report]);
  return h('div',{ref,className:'yd-board','aria-hidden':true});
}

export function DailyView({reports,total,failed,day,onOpen,retry,en}:any) {
  const t=(he:string,english:string)=>en?english:he;
  const pending=total-reports.length-failed;
  const date=new Date(day+'T12:00:00').toLocaleDateString(en?'en-US':'he-IL',{day:'numeric',month:'long'});
  const ranked:Report[]=[...reports].sort((a,b)=>b.accuracy-a.accuracy);
  const top=ranked[0];
  return h('section',{className:'yd',dir:en?'ltr':'rtl'},
    h('div',{className:'yd-top'},h('span',null,'VEYRA  /  DAILY REVIEW'),h('span',null,date)),
    h('div',{className:'yd-coach'},
      h('img',{src:'/coach-avatar.webp',alt:t('מאמן Veyra','Veyra coach')}),
      h('div',{'aria-live':'polite'},
        h('h2',null,pending?t('אני מנתח את המשחקים שלך…','Reviewing your games…'):
          !top?t('לא הצלחתי להשלים את הניתוח','Analysis unavailable'):
          t('ניתחתי בשבילך את משחקי אתמול','I reviewed your games from yesterday')),
        top && !pending && h('p',null,
          t('בוא נתחיל במשחק מול ','Let’s start with your game against '),
          h('bdi',null,top.game.opponent),t('. הגעת ל־','. You reached '),
          h('bdi',{dir:'ltr'},top.accuracy.toFixed(1)+'%'),
          t(' דיוק. נסתכל יחד על המהלך שלך בתור ',' accuracy. Let’s look at your move on turn '),
          Math.floor(top.ply/2)+1,'.'))),
    pending>0 && h('progress',{max:total,value:reports.length+failed,'aria-label':t('התקדמות','Progress')}),
    h('div',{className:'yd-grid'},ranked.map((r:Report,i:number)=>{
      const g=r.game, counts=r.summary.counts[g.playerColor];
      return h('article',{key:g.id},
        h('div',{className:'yd-line'},h('bdi',null,g.opponent),h('span',null,en?g.result:({win:'ניצחון',draw:'תיקו',loss:'הפסד'} as any)[g.result])),
        h('div',{className:'yd-meta'},g.opponentRating||'—','  ·  ',g.timeClass,'  ·  ',g.timeControlLabel),
        h('div',{className:'yd-score'},h(MiniBoard,{report:r}),h('div',null,
          h('small',null,!pending && !i && reports.length>1?t('הדיוק הגבוה ביותר','Highest accuracy'):t('דיוק','Accuracy')),
          h('strong',{dir:'ltr'},r.accuracy.toFixed(1)+'%'),
          h('small',null,t('מהלכים מיטביים','Best moves'),' · ',counts.best||0))),
        h('button',{onClick:()=>onOpen(r)},t('לניתוח המשחק  ←','View review  →')));
    })),
    top && h('footer',null,t('המשחקים נבחרו לפי התוצאה ודירוג היריב ומוצגים לפי הדיוק שלך.','Selected by result and opponent rating, ranked by your accuracy.')),
    failed>0 && h('button',{onClick:retry,disabled:!!pending},t('ניתוח נכשל · ניסיון נוסף','Analysis failed · Retry')+' ('+failed+')'));
}

export function DailyPanel({games,Chess,analyzePosition,onOpen,en}:any) {
  const [day,setDay]=React.useState(()=>yesterday());
  React.useEffect(()=>{const id=setInterval(()=>setDay(yesterday()),30000);return ()=>clearInterval(id);},[]);
  const picks=React.useMemo(()=>dailyPicks(games,day),[games,day]);
  const [state,update]=React.useState({picks,reports:[],failed:0});
  const [attempt,retry]=React.useState(0);
  React.useEffect(()=>{
    let stopped=false;
    async function run(){
      const reports:Report[]=[];
      let failed=0;
      const publish=()=>update({picks,reports:[...reports],failed});
      publish();
      if(!picks.length)return;
      const openings=new Set<string>();
      if(picks.some(g=>!cache.has(g))) {
        try{
          const rows=await (await fetch('/data/openings.json')).json();
          for(const row of rows)if(row.m)openings.add(row.m.trim());
        }catch{/* Same fallback as manual review. */}
      }
      for(const game of picks){
        if(stopped)return;
        try{
          const report=cache.get(game) || await dailyReport(game,Chess,analyzePosition,openings,()=>stopped);
          if(stopped)return;
          cache.set(game,report);
          reports.push(report);
        }catch{if(stopped)return;failed++;}
        publish();
      }
    }
    run();
    return ()=>{stopped=true;};
  },[picks,attempt]);
  if(!picks.length || state.picks!==picks)return null;
  return h(DailyView,{...state,total:picks.length,day,onOpen,en,retry:()=>retry(attempt+1)});
}
