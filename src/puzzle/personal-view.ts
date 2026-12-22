import {puzzleTask,practiceOptions,useLearning} from '../learning-history.js';
import {PracticeLine} from '../practice-line.js';
import {Owl} from "../owl.js";
import {checkDecision,DecisionLine,decisionHints,MoveEntry} from '../decision.js';
import {useLessonAudio} from '../lesson-audio.js';
// "אימון אישי": practice kit of 15 puzzles built from the user's own mistakes, plus the DNA panel.
import type { PuzzleDto } from './api.js';
import type { PuzzleData, Snapshot } from './data.js';
import { PuzzleBoard, judge, sanFor, sideName } from './board-view.js';

const Chess=(window as any).ChessLib.Chess;
const h = React.createElement;
const useState = React.useState as <T>(v: T | (() => T)) => [T, (v: T | ((p: T) => T)) => void];
const useRef = React.useRef as <T>(v: T) => { current: T };
const useEffect = React.useEffect as (fn: () => void | (() => void), deps?: unknown[]) => void;

export const MOTIF_LABEL: Record<string, string> = {
  missed_mate: 'מט שהוחמץ', hanging_piece: 'כלי תלוי', endgame: 'סיום', general: 'כללי',
  king_safety: 'ביטחון המלך', opening: 'פתיחה', time_pressure: 'לחץ זמן',
};

export function dnaMessage(code: string): string {
  switch (code) {
    case 'daily_cap': case 'daily_or_rate_limit': return 'הגעת למגבלת הניתוח היומית. אפשר להמשיך מחר.';
    case 'network': return 'אין חיבור כרגע. נסה שוב בעוד רגע.';
    case 'auth': return 'צריך להתחבר מחדש כדי להריץ DNA.';
    case 'job_failed': return 'הניתוח נעצר בגלל שגיאה. אפשר להפעיל אותו שוב.';
    case 'rate_limited': return 'ספק המשחקים הגביל זמנית את הבקשות. הניתוח ימשיך בהפעלה הבאה.';
    default: return 'לא הצלחנו להפעיל את הניתוח. נסה שוב.';
  }
}

export function reportSummary(report: any): string {
  if (!report) return '';
  const warns: string[] = Array.isArray(report.warnings) ? report.warnings : [];
  if (warns.includes('no_source') || (report.gamesScanned === 0 && warns.some((w) => w.endsWith(':not_found')))) {
    return 'לא מצאנו משחקים. הגדר שם משתמש של Chess.com או Lichess במסך הארכיון ונסה שוב.';
  }
  if (!report.gamesScanned) return 'אין משחקים חדשים לניתוח כרגע.';
  if (!report.puzzlesAdded) return 'נותחו ' + report.gamesScanned + ' משחקים ולא נמצאו טעויות שמתאימות לפאזל.';
  return 'נותחו ' + report.gamesScanned + ' משחקים ונוספו ' + report.puzzlesAdded + ' פאזלים מהטעויות שלך.';
}

function DnaPanel({ data, snap }: { data: PuzzleData; snap: Snapshot }) {
  const s = snap.state;
  if (!s) return null;
  const job = s.job;
  const seedsOnly = s.pool.total === 0;
  let body: any;
  if (job) {
    const total = job.gamesTotal || 0;
    body = h('div', null,
      h('b', null, 'מנתח את המשחקים שלך'),
      h('p', { className: 'muted', 'aria-live': 'polite' }, 'משחק ' + Math.min(job.gamesDone + 1, Math.max(total, 1)) + ' מתוך ' + total + ' • נוספו ' + job.puzzlesAdded + ' פאזלים'),
      h('div', { className: 'puzzle-progress', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': job.gamesDone },
        h('span', { style: { width: (total ? Math.round((job.gamesDone / total) * 100) : 5) + '%' } })),
      h('p', { className: 'muted' }, 'אפשר להמשיך לתרגל. הניתוח נמשך ברקע וגם אם תסגור את האפליקציה.'));
  } else {
    body = h('div', null,
      h('b', null, seedsOnly ? 'עדיין אין לך פאזלים מהמשחקים שלך' : 'הבריכה שלך: ' + s.pool.total + ' פאזלים (' + s.pool.fresh + ' חדשים)'),
      h('p', { className: 'muted' }, seedsOnly
        ? 'כרגע מוצגים פאזלים לדוגמה. הרץ DNA כדי שנמצא את הטעויות האמיתיות שלך ונהפוך אותן לפאזלים.'
        : 'רוצה עוד? הרץ DNA נוסף והמשחקים הבאים שלך יהפכו לפאזלים.'),
      h('button', { className: 'primary', disabled: snap.dnaBusy || snap.authLost, onClick: () => data.startDna() }, snap.dnaBusy ? 'מפעיל...' : seedsOnly ? 'הרץ DNA על המשחקים שלי' : 'הרץ DNA נוסף'));
  }
  const summary = !job && snap.lastReport ? reportSummary(snap.lastReport) : '';
  return h('section', { className: 'panel puzzle-dna' }, body,
    summary && h('p', { className: 'puzzle-dna-result', role: 'status' }, summary),
    snap.message && h('p', { className: 'puzzle-error', role: 'alert' }, dnaMessage(snap.message)));
}

export function PersonalView({ data, snap, analyzePosition,userId }: { userId:string;analyzePosition:any; data: PuzzleData; snap: Snapshot }) {
  const kitObj = snap.state?.kits?.regular || null;
  const kit: PuzzleDto[] = kitObj ? kitObj.puzzles : [];
  const kitId = kitObj ? kitObj.id : '';
  // The parent keys this component by account + kit. Restore before the first write.
  const [saved]=useState(()=>kitId?data.readSession(kitId):null);
  const [idx, setIdx] = useState(saved?Math.min(saved.idx,kit.length):0);
  const [solved, setSolved] = useState(saved?.solved||0);
  const [fb, setFb] = useState<{ kind: 'ok' | 'miss'; text: string; wrongSquare?:string } | null>(null);
  const [misses, setMisses] = useState(0);
  const [locked, setLocked] = useState(false);
  const [hint, setHint] = useState(0);
  const [flushed, setFlushed] = useState(false);
  const answered = useRef(saved?.answered||false);
  const attempt=useRef(0);
  const journal=useLearning(userId);
  const [branch,setBranch]=useState<null|{fen:string;free:boolean;card?:PuzzleDto}>(null);
  const [topic,setTopic]=useState('');
  const [practice,setPractice]=useState(false);
  const [auto,setAuto]=useState(false);
  const [detail,setDetail]=useState('');
  const [line,setLine]=useState<string[]>([]);
  const [shown,setShown]=useState('');
  const audio=useLessonAudio();
  useEffect(()=>{
    if(auto&&fb?.kind==='ok'){
      const t=setTimeout(next,6000);
      return ()=>clearTimeout(t);
    }
  },[fb,auto]);
  useEffect(()=>()=>{attempt.current++;},[]);
  const startedAt = useRef(Date.now());
  const timer = useRef<any>(null);

  useEffect(() => { if (kitId) data.writeSession(kitId, idx, solved, answered.current); }, [kitId, idx, solved, fb]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const finished = kit.length > 0 && idx >= kit.length;
  useEffect(() => { // end of kit: send everything and ask for the next kit
    if (!finished) return;
    let live = true;
    data.flush({ final: true }).then(() => { if (live) setFlushed(true); });
    return () => { live = false; };
  }, [finished]);

  const cur = kit[idx] || null;

  function next() {
    attempt.current++;setLine([]);setShown('');setDetail('');
    clearTimeout(timer.current);
    answered.current = false; startedAt.current = Date.now();
    setFb(null); setHint(0); setLocked(false); setMisses(0); setIdx((i) => i + 1);
  }
  function onMove(uci: string): 'correct' | 'wrong' | 'illegal' {
    if (!cur || locked) return 'illegal';
    const j = judge(cur, uci);
    if (!j.verdict) return 'illegal';
    const token=++attempt.current, ms=Date.now()-startedAt.current;
    const first=!answered.current;
    setLocked(true);setDetail('המנוע בודק את המסע ואת תגובת היריב…');
    checkDecision(Chess,analyzePosition,cur.fen,uci,cur.solution[0],cur.played).then(d=>{
      if(token!==attempt.current)return;
      const ok=d.kind==='correct'||d.kind==='alternative';
      const consistent=ok===(j.verdict === 'correct');
      if(d.kind==='uncertain'||(!ok&&!consistent))throw Error('inconclusive');
      if(first&&consistent&&!practice&&!hint&&!data.isPractice(kitId,cur.id)){
        data.recordAttempt('regular',cur,{solved:ok,ms,move:uci,viaAlt:j.viaAlt});
      }
      data.markPractice(kitId,cur.id);
      journal.save(puzzleTask(cur),{kind:d.kind,at:Date.now(),ms:Math.max(0,ms),first,step:0,hint});
      answered.current=true;
      setLine([d.move.uci,...(d.reply?[d.reply.uci]:[])]);setShown(d.move.fenAfter);
      audio.cue(d.kind);
      if(d.reply)timer.current=setTimeout(()=>{
        if(token!==attempt.current)return;
        setShown(d.fen);audio.cue(d.reply.san.endsWith('+')?'check':d.reply.captured?'capture':'move');
      },800);
      setDetail((d.kind==='alternative'?'חלופה טובה · ':'')+d.text+(consistent?'':' חלופה שאומתה מקומית, ללא דירוג.'));
      if(ok){
        if(first)setSolved(n=>n+1);
        setFb({kind:'ok',text: j.viaAlt ? 'נכון! גם המהלך הזה עובד.' : 'נכון!'});
      }else{
        setMisses(n=>n+1);
        setFb({kind:'miss',wrongSquare:d.move.to,text: misses >= 1 ? 'לא מדויק. המהלך הנכון: ' + sanFor(cur.fen, cur.solution[0]) : 'לא המהלך הזה. נסה שוב.'});
      }
    }).catch(()=>{
      if(token!==attempt.current)return;
      setLocked(false);setDetail('אין בדיקה חד־משמעית למסע הזה. אין שינוי בדירוג. אפשר לנסות שוב.');
    });
    return 'wrong'; // Keep the immutable source until the async check returns.
  }
  function retry() { setFb(null); setLocked(false); setLine([]);attempt.current++;clearTimeout(timer.current);setShown('');setDetail(''); }
  function reveal() { if(!cur)return;setLine([cur.solution[0]]);clearTimeout(timer.current);setShown(cur.fen);setDetail('בחר במסע כדי להציג את הפתרון על הלוח.'); if (cur) setFb({ kind: 'miss', text: 'המהלך הנכון: ' + sanFor(cur.fen, cur.solution[0]) }); setMisses(2); }
  function skip() { if (cur) next(); }
  async function removeCurrent() {
    if (!cur || cur.origin !== 'harvest') return;
    const token=attempt.current;
    if (await data.remove(cur.id)&&token===attempt.current) next();
  }

  const header = h(DnaPanel, { data, snap });
  const banners = [
    journal.failed&&h('p',{key:'history',role:'alert'},'יומן האימון לא נשמר במכשיר. אפשר להמשיך.'),
    snap.offline && h('p', { key: 'o', className: 'puzzle-offline', role: 'status' }, 'אין חיבור. התוצאות נשמרות במכשיר ויישלחו כשהחיבור יחזור.' + (snap.pending ? ' ממתינות: ' + snap.pending : '')),
    snap.authLost && h('p', { key: 'a', className: 'puzzle-error', role: 'alert' }, 'ההתחברות פגה. התחבר שוב כדי לשמור את התוצאות. הן לא אבדו.'),
  ];

  if (!kit.length) return h('div', null, ...banners, header, h('div', { className: 'result-card' }, h('h2', null, 'אין פאזלים זמינים כרגע.')));

  if (finished) {
    return h('div', null, ...banners, header,
      h('div', { className: 'result-card puzzle-summary' },
        h('h2', null, 'סיימת את הסט: ' + solved + ' מתוך ' + kit.length),
        h('p', { className: 'muted', role: 'status' }, flushed ? (snap.pending ? 'חלק מהתוצאות יישלחו כשהחיבור יחזור.' : 'הסט הסתיים. ניסיונות אימון אינם מדורגים.') : 'שומר את התוצאות...'),
        h('div', { className: 'bot-side-actions' },
          h('button', { className: 'primary', disabled: !flushed, onClick: () => { setIdx(0); setSolved(0); setFlushed(false); answered.current = false; startedAt.current = Date.now(); } }, 'תרגול נוסף'))));
  }

  if(branch){
    const card=branch.card||cur;
    return h(PracticeLine,{Chess,fen:branch.fen,free:branch.free,side:card.fen.split(' ')[1],analyze:analyzePosition,
      label:'חזרה לחידה',back:()=>setBranch(null),
      onAttempt:branch.card?event=>{if(event.step===0)journal.save(puzzleTask(card),event);}:undefined});
  }
  const train=(fen:string,free:boolean,card?:PuzzleDto)=>{
    clearTimeout(timer.current);setAuto(false);
    data.markPractice(kitId,(card||cur).id);
    if(!answered.current&&!card){answered.current=true;data.writeSession(kitId,idx,solved,true);}
    setBranch({fen,free,card});
  };
  const selectedTopic=topic||cur.motif;
  const {pace,options}=practiceOptions(kit,journal.book,selectedTopic);
  const topics=[...new Set(kit.map(p=>p.motif))];
  const canPlay=shown&&new Chess(shown);
  const src = cur && cur.source;
  const sourceLine = cur && cur.origin === 'harvest'
    ? 'מהמשחק שלך' + (src && src.opponent ? ' מול ' + src.opponent : '') + (src && src.date ? ' (' + src.date + ')' : '') + (src && src.moveNumber ? ' • מהלך ' + src.moveNumber : '') + (cur.played ? ' • שיחקת: ' + sanFor(cur.fen, cur.played) : '')
    : 'פאזל לדוגמה';
  const hintTxt=cur&&hint?decisionHints(Chess,cur.fen,cur.solution[0])[hint-1]:'';
  const trained=data.isPractice(kitId,cur.id);
  const unranked=practice||hint>0||answered.current||trained;
  const prompt=cur.motif==='missed_mate'?'איך אפשר לתת מט? בדוק את משבצות המילוט.':cur.motif==='hanging_piece'?'איזה כלי נשאר בלי הגנה?':'מצא מסע ששומר על ההערכה הטובה ביותר.';
  return h('div',{className:'personal-training'},...banners,
    h('div',{className:'lesson-stage'+(audio.reduced?' still':'')},
      h(PuzzleBoard,{correctSquare:fb?.kind==='ok'&&shown&&shown.split(' ')[1]!==cur.fen.split(' ')[1]?line[0]?.slice(2,4):undefined,
        fen:shown||cur.fen,orientation:cur.fen.split(' ')[1],locked,animate:!audio.reduced,onMove,label:'לוח הפאזל',
        wrongSquare:shown&&shown!==cur.fen?fb?.wrongSquare:undefined,
        hintSquare:hint===1&&!locked?cur.solution[0].slice(0,2):undefined,
        arrow:hint===2&&!locked?cur.solution[0]:shown===cur.fen?'':line[shown?.split(' ')[1]===cur.fen.split(' ')[1]?1:0]}),
      h('aside',{className:'panel lesson-coach bot-side-panel'},
        h('div',{className:'lesson-progress'},
          h('span',{className:'puzzle-stat'},h('div',null,(idx+1)+'/'+kit.length),'פאזל'),
          h('strong',null,'נכונים בניסיון ראשון · '+solved)),
        h('progress',{value:idx+Number(fb?.kind==='ok'),max:kit.length,'aria-label':'התקדמות בסט'}),
        h('div',{className:'muted puzzle-meta'},sideName(cur.fen)+' לשחק · '+(MOTIF_LABEL[cur.motif]||cur.motif)+' · '+sourceLine),
        h('div',{className:'lesson-message',role:'status'},
          h(Owl,{kind:fb?.kind==='ok'?'best':fb?'mistake':'book',loading:locked&&!fb,lang:'he'}),
          h('div',{className:fb?'puzzle-feedback is-'+fb.kind:''},
            h('strong',null,fb?fb.text:locked?'בודק…':prompt),
            detail&&h('p',null,detail),hintTxt&&!fb&&h('p',{className:'puzzle-hint'},hintTxt))),
        line.length>0&&h(DecisionLine,{Chess,fen:cur.fen,moves:line,shown,onSelect:f=>{
          setAuto(false);clearTimeout(timer.current);setShown(f);
        }}),
        h('small',null,unranked?'המשך התרגול ללא דירוג.':'מדורג · רק הניסיון הראשון נספר. טעות עלולה להוריד דירוג. רמז מבטל דירוג לחידה.'),
        h('div',{className:'lesson-actions'},
          !locked&&h('button',{onClick:()=>{data.markPractice(kitId,cur.id);data.writeSession(kitId,idx,solved,true);setHint(v=>Math.min(2,v+1));},disabled:hint>=2},hint===0?'רמז':hint<2?'רמז נוסף':'אין רמזים נוספים'),
          fb&&h('button',{className:fb.kind==='miss'?'primary':'',onClick:retry},fb.kind==='miss'?'נסה שוב':'תרגול חוזר'),
          fb&&fb.kind==='miss'&&misses<2&&h('button',{ onClick: reveal }, 'הצג פתרון'),
          h('button',{className:fb?.kind==='miss'?'':'primary',onClick:skip,disabled:locked&&!fb},fb?.kind==='ok'?'לפאזל הבא ←':'הפאזל הבא')),
        (!locked||fb)&&h('div',{className:'lesson-options'},
          fb&&canPlay&&!canPlay.isCheckmate()&&!canPlay.isDraw()&&h('button',{onClick:()=>train(shown,false)},'המשך מול המנוע'),
          h('button',{onClick:()=>train(cur.fen,true)},answered.current?'ניתוח חופשי':'ניתוח חופשי · מעבר לאימון ללא דירוג'),
          h('details',null,h('summary',null,'בחירת תרגול וחזרות'),
            h('label',null,'נושא',h('select',{value:selectedTopic,onChange:e=>setTopic(e.target.value)},topics.map(t=>h('option',{key:t,value:t},MOTIF_LABEL[t]||t)))),
            h('p',null,pace.interval?'ב־'+pace.n+' חידות שונות נפתרו '+pace.clean+' ללא עזרה. טווח משוער של 95% להצלחה ללא עזרה · '+pace.interval.join('–')+'%. חציון זמן '+Math.round(pace.median/1000)+' שניות. '+
              (pace.direction>0?'מומלץ לעלות בקושי.':pace.direction<0?'מומלץ לתרגל ברמה קלה יותר.':'מומלץ לשמור על הקושי הנוכחי.'):
              'נאספו '+pace.n+' מתוך 20 חידות שונות בנושא. עד אז הקושי לבחירתך.'),
            h('small',null,'תרגול ללא דירוג · חזרות שהגיע זמנן מוצגות קודם'),
            options.map(({p,due},i)=>h('button',{key:p.id,onClick:()=>train(p.fen,false,p)},
              (i===0&&pace.interval?'מומלץ · ':'')+'חידה '+(kit.indexOf(p)+1)+' · '+p.rating+(due?(due<=Date.now()?' · לחזרה':' · חזרה ב־'+new Date(due).toLocaleDateString('he-IL')):''))))),
        h('div',{className:'lesson-options'},!locked&&h(MoveEntry,{onMove:uci=>onMove(uci)!=='illegal'}),
          h('details',null,h('summary',null,'מצב אימון, צליל והמשך'),
           h('label',null,h('input',{type:'checkbox',checked:unranked,disabled:locked||!!hint||answered.current||trained,onChange:e=>setPractice(e.target.checked)}),'אימון ללא דירוג'),
           h('label',null,h('input',{type:'checkbox',checked:auto,onChange:e=>setAuto(e.target.checked)}),'המשך אוטומטי אחרי 6 שניות'),
           audio.controls,cur.origin==='harvest'&&h('button',{className:'puzzle-remove',onClick:removeCurrent},'הסר פאזל זה'))))),
    header);
}
