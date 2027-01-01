import { Owl } from './owl.js';
import { dailyHighlight } from './daily-review.js';
const h = React.createElement;
type Report = ReturnType<typeof dailyHighlight>;

function MiniBoard({report}: {report: Report}) {
  const ref = React.useRef(null), current=React.useRef(null);
  React.useEffect(()=>{
    const {Chessboard,COLOR,BORDER_TYPE}=(window as any).ChessBoardLib;
    const board=new Chessboard(ref.current,{position:report.fen,orientation:COLOR[report.game.playerColor],
      responsive:true,assetsUrl:'/vendor/cm-chessboard/',style:{borderType:BORDER_TYPE.none,cssClass:'default',pieces:{file:'pieces/standard.svg'}}});
    current.current=board;
    return ()=>{current.current=null;board.destroy()};
  },[]);
  React.useEffect(()=>{
    const board=current.current;
    if(!board)return;
    const side=window.ChessBoardLib.COLOR[report.game.playerColor];
    board.setPosition(report.fen,false);
    if(board.getOrientation()!==side)board.setOrientation(side,false);
  },[report.fen,report.game.playerColor]);
  return h('div',{ref,className:'yd-board','aria-hidden':true});
}

export function DailyView({reports,total,failed,day,onOpen,retry,en}:any) {
  const t=(he:string,english:string)=>en?english:he;
  const pending=total-reports.length-failed;
  const date=new Date(day+'T12:00:00').toLocaleDateString(en?'en-US':'he-IL',{day:'numeric',month:'long'});
  const ranked:Report[]=reports;
  const top=ranked[0];
  return h('section',{className:'yd',dir:en?'ltr':'rtl'},
    h('div',{className:'yd-top'},h('span',null,'VEYRA  /  DAILY REVIEW'),h('span',null,date)),
    h('div',{className:'yd-coach'},
      h(Owl,{kind:'best'}),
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
    top && h('footer',null,t('המשחקים מדורגים לפי הדיוק שלך.','Ranked by your accuracy.')),
    failed>0 && h('button',{onClick:retry,disabled:!!pending},t('ניתוח נכשל · ניסיון נוסף','Analysis failed · Retry')+' ('+failed+')'));
}


// Home and Archive subscribe to the same report. No worker or fetch here.
export function DailyPanel({report,Chess,onOpen,retry,en}:any) {
  const reports = React.useMemo(() => (report?.games || []).flatMap(game => {
    try { return [dailyHighlight(Chess,game)]; } catch { return []; }
  }), [report?.games,Chess]);
  if (!report) return null;
  if (report.status === 'running') {
    const {done,total} = report.progress;
    return h('section',{className:'yd',role:'status'},
      h('strong',null,en?'Reviewing yesterday’s games…':'מנתח את משחקי אתמול…'),
      total > 0 && h('progress',{value:done,max:total}));
  }
  const failed = report.games.length - reports.length + (report.failedCount || 0);
  if (!reports.length && !failed) return null;
  return h(DailyView,{reports,total:reports.length+failed,failed,day:report.date,
    retry,en,onOpen:({game,ply})=>onOpen(game,ply)});
}
