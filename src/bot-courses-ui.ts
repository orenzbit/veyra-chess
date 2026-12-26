// Decomposed React UI components for DNA-Driven Hybrid Bot Courses.
// Clean lifecycle management for cm-chessboard (no moveInputAnimate errors when finishing a lesson!),
// full support for bot-first sparring positions, 5-game follow-up display, and continuity preservation.

import {lessonTask,reminder,topicMatch,useLearning} from './learning-history.js';
import {MoveMark, type MoveMarks} from './move-mark.js';
import {Owl} from './owl.js';
import {DecisionLine,checkDecision,decisionHints,MoveEntry} from './decision.js';
import {useLessonAudio} from './lesson-audio.js';
import { drawBoardArrowsAligned, type BoardArrow } from './board-arrows.js';
import { legalMoveHints } from './legal-move-hints.js';
import type { TiltClockReport } from './dna-tilt-clock.js';
import type { InProgressLessonSnapshot, LessonFollowUpTracker, UserEvolutionState } from './evolution-store.js';
import {
  buildPersonalizedBotCourses,
  courseCompletionStats,
  createLessonFollowUpEvent,
  evaluateDrillMove,
  evaluateSparringMove,
  formatFollowUpProgressHe,
  initSparringPosition,
  loadCourseProgress,
  markLessonCompleted,
  saveCourseProgress,
  type BotCourse,
  type CourseLesson,
  type CourseProgressMap,
  type CourseStage,

} from './bot-courses.js';

export function CourseBoard({ correctSquare, wrongSquare, hintSquare, fen, orientation, arrows, interactive, onUserMove, showCoordinates }: MoveMarks & {
  fen: string;
  orientation: 'white' | 'black';
  arrows: BoardArrow[];
  interactive: boolean;
  onUserMove?: (from: string, to: string) => boolean;
  showCoordinates?: boolean;
}) {
  const ReactObj = (globalThis as any).React;
  const h = ReactObj.createElement;
  const { useEffect, useRef } = ReactObj;
  const boardElRef = useRef(null);
  const svgRef = useRef(null);
  const boardRef = useRef(null);
  const onMoveRef = useRef(onUserMove);
  const interactiveRef = useRef(interactive);
  const fenRef = useRef(fen);
  onMoveRef.current = onUserMove;
  interactiveRef.current = interactive;
  fenRef.current = fen;

  // Keep the Chessboard instance mounted across stage transitions (e.g. sparring -> done)
  // and gate move input via interactiveRef so cm-chessboard never crashes in moveInputAnimate!
  useEffect(() => {
    const Lib = (globalThis as any).ChessBoardLib;
    if (!Lib || !boardElRef.current) return;
    const { Chessboard, COLOR, BORDER_TYPE } = Lib;
    const b = new Chessboard(boardElRef.current, {
      position: fen,
      orientation: orientation === 'black' ? COLOR.black : COLOR.white,
      responsive: true,
      assetsUrl: '/vendor/cm-chessboard/',
      style: { borderType: BORDER_TYPE.none, cssClass: 'default', showCoordinates: Boolean(showCoordinates), pieces: { file: 'pieces/standard.svg' }, animationDuration: 260 },
    });
    boardRef.current = b;
    b.enableMoveInput((ev: any) => {
      if (!interactiveRef.current) return false;
      if (ev.type === 'moveInputStarted') { ev.legalMoves = legalMoveHints((globalThis as any).ChessLib.Chess, fenRef.current, ev.squareFrom); return true; }
      if (ev.type === 'validateMoveInput') {
        return Boolean(onMoveRef.current?.(ev.squareFrom, ev.squareTo));
      }
      return true;
    }, orientation === 'black' ? COLOR.black : COLOR.white);

    return () => {
      try { b.disableMoveInput?.(); } catch {}
      try { b.destroy(); } catch {}
      boardRef.current = null;
    };
  }, [orientation]);

  useEffect(() => {
    const b = boardRef.current;
    if (!b || !fen) return;
    // Defer setPosition slightly past synchronous validateMoveInput return so cm-chessboard
    // completes its internal drop animation cleanly without racing moveInputAnimate.
    const timer = setTimeout(() => {
      try { boardRef.current?.setPosition(fen, true); } catch {}
    }, 20);
    return () => clearTimeout(timer);
  }, [fen]);

  useEffect(() => {
    const redraw = () => {
      if (!svgRef.current || !boardElRef.current) return;
      try { drawBoardArrowsAligned(svgRef.current, boardElRef.current, arrows || [], orientation); } catch {}
    };
    redraw();
    const raf = requestAnimationFrame(redraw);
    const t = setTimeout(redraw, 60);
    window.addEventListener('resize', redraw);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); window.removeEventListener('resize', redraw); };
  }, [arrows, orientation, fen]);

  return h('div', { className: 'evo-course-board-wrap' },
    h('div', { ref: boardElRef, className: 'board' }),
    h('svg', { ref: svgRef, className: 'arrow-layer' }),
    h(MoveMark,{correctSquare,wrongSquare,hintSquare,orientation})
  );
}

function CourseListView({ journal, courses, activeCourse, progress, followUps, inProgressLesson, onSelectCourse, onOpenLesson, onResume }: {
  journal: ReturnType<typeof useLearning>;
  courses: BotCourse[];
  activeCourse: BotCourse | undefined;
  progress: CourseProgressMap;
  followUps: LessonFollowUpTracker[];
  inProgressLesson: InProgressLessonSnapshot | null;
  onSelectCourse: (id: string) => void;
  onOpenLesson: (lesson: CourseLesson) => void;
  onResume?: (snapshot: InProgressLessonSnapshot) => void;
}) {
  const h = (globalThis as any).React.createElement;
  return h('div', { className: 'evo-courses-list-wrap' },
    inProgressLesson && h('div', { className: 'evo-continuity-banner', 'data-evo-in-progress': inProgressLesson.lessonId },
      h('span', null, `📌 יש לך שיעור פתוח שנשמר גם אחרי סקירות חדשות: ${inProgressLesson.lessonTitleHe}`),
      h('button', {
        className: 'evo-action-btn',
        onClick: () => {
          const c = courses.find(x => x.id === inProgressLesson.courseId);
          const l = c?.lessons.find(x => x.id === inProgressLesson.lessonId);
          if (onResume) onResume(inProgressLesson);
          else if (c && l) { onSelectCourse(c.id); onOpenLesson(l); }
        },
      }, 'המשך שיעור ←')
    ),
    followUps.filter(f=>f.baselineOpportunityGames).map(f=>h('p',{key:f.courseId+f.lessonId,'data-course-tracker':f.lessonId},formatFollowUpProgressHe(f))),
    h('div', { className: 'evo-course-tabs' },
      courses.map(course => {
        const st = courseCompletionStats(course, progress);
        const isSel = course.id === activeCourse?.id;
        return h('button', {
          key: course.id,
          className: 'evo-course-tab ' + (isSel ? 'is-active' : ''),
          'data-course-id': course.id,
          onClick: () => onSelectCourse(course.id),
        },
          h('div', { className: 'evo-course-tab-top' },
            h('span', { className: 'evo-course-piece' }, course.teacherPiece),
            h('strong', null, course.titleHe),
            h('span', { className: 'evo-meta-pill' }, course.dnaMetricTagHe)
          ),
          h('small', { className: 'muted' }, `${course.teacherNameHe} (הדמיה) · ${st.done}/${st.total} שיעורים הושלמו`)
        );
      })
    ),
    activeCourse && h('section', { className: 'evo-card evo-course-detail' },
      h('div', { className: 'evo-card-top' },
        h('div', null,
          h('h2', null, activeCourse.titleHe),
          h('p', { className: 'muted' }, `${activeCourse.teacherNameHe} (הדמיה) · ${activeCourse.teacherContributionHe || activeCourse.teacherRoleHe}`)
        ),
        h('span', { className: 'evo-meta-pill' }, activeCourse.dnaMetricTagHe)
      ),
      h('p', { className: 'evo-advice' }, '🎯 למה הקורס נבנה עבורך: ', activeCourse.dnaReasonHe),
      activeCourse.lessons[0]?.sourceGameLabelHe && h('div', { className: 'evo-card evo-personal-recommendation', 'data-personal-recommendation': 'true' },
        h('strong', null, 'המלצה אישית מובילה'),
        h('p', { className: 'muted' }, `${activeCourse.lessons[0].sourceGameLabelHe} · ${activeCourse.lessons[0].sourceSpeed || 'קצב לא ידוע'}`),
        h('p', null, `עמדת ${activeCourse.lessons[0].playerSide === 'black' ? 'שחור' : 'לבן'} · שיחקת ${activeCourse.lessons[0].sourceGameLabelHe.match(/, ([^)]*)\)/)?.[1] || 'מהלך מתועד'}. ${activeCourse.lessons[0].inspectExplanationHe}`),
        activeCourse.lessons[0].strengthExample && h('small', { className: 'muted' }, `דוגמה חיובית דומה: ${activeCourse.lessons[0].strengthExample.playedSan || activeCourse.lessons[0].strengthExample.bestSan || 'מהלך חזק'} שהצליח.`)
      ),
      activeCourse.personalSignalHe && h('p', { className: 'muted' }, '🧬 ', activeCourse.personalSignalHe),
      h('div', { className: 'evo-lessons-grid' },
        activeCourse.lessons.map((lesson, idx) => {
          const task=lessonTask(activeCourse.id,lesson);
          const due=reminder(journal.book,task)?.due;
          const prev=activeCourse.lessons[idx-1];
          const prerequisite=prev&&!progress[activeCourse.id+':'+prev.id]&&prev.originKind==='base-training';
          const doneRec = progress[`${activeCourse.id}:${lesson.id}`];
          const fu = followUps.find(f => f.courseId === activeCourse.id && f.lessonId === lesson.id);
          return h('article', {
            key: lesson.id,
            className: 'evo-lesson-card ' + (doneRec ? 'is-done' : ''),
            'data-lesson-id': lesson.id,
            'data-lesson-origin': lesson.originKind || 'base-training',
          },
            h('div', { className: 'evo-lesson-head' },
              h('span', { className: 'evo-lesson-num' }, doneRec ? '✅' : `${idx + 1}`),
              h('div', null,
                h('strong', null, lesson.titleHe),
                h('small', { className: 'muted' }, lesson.subtitleHe)
              ),
              lesson.originBadgeHe && h('span', { className: 'evo-meta-pill' }, lesson.originBadgeHe)
            ),
            h('p', { className: 'muted' }, doneRec ? formatFollowUpProgressHe(fu) : `📌 ${lesson.selectionReasonHe || lesson.dnaFollowUpHe}`),
            prerequisite&&h('small',null,'מומלץ לתרגל קודם את '+prev.titleHe),
            due&&h('div',{'data-review-due':due},due<=Date.now()?'הגיע הזמן לחזור על השיעור':
              'חזרה מוצעת ב־'+new Date(due).toLocaleDateString('he-IL'),
              due<=Date.now()&&h('button',{onClick:()=>journal.save(task,'defer')},'דחייה למחר')),
            h('button', {
              className: 'primary evo-start-lesson-btn',
              'data-start-lesson': lesson.id,
              onClick: () => onOpenLesson(lesson),
            }, doneRec ? 'תרגל שוב ←' : 'התחל שיעור ←')
          );
        })
      )
    )
  );
}

function LessonStageControls({ stage, activeLesson, drillIdx, drillSolved, sparMoves, stats, followUp, teacherBotObj, onStartDrills, onNextDrillOrSparring, onLaunchSparringBot, onBackToList }: {
  stage: CourseStage;
  activeLesson: CourseLesson;
  drillIdx: number;
  drillSolved: boolean;
  sparMoves: number;
  stats: { correct: number; mistakes: number };
  followUp: LessonFollowUpTracker | null;
  teacherBotObj: any;
  onStartDrills: () => void;
  onNextDrillOrSparring: () => void;
  onLaunchSparringBot?: (teacherBot: any, startFen: string, side: 'white' | 'black') => void;
  onBackToList: () => void;
}) {
  const h = (globalThis as any).React.createElement;
  if (stage === 'inspect') {
    return h('div', { className: 'evo-stage-actions' },
      h('button', { className: 'primary', 'data-course-start-drills': 'true', onClick: onStartDrills }, `המשך לתרגילים על הלוח (${activeLesson.drills.length}) ←`)
    );
  }
  if (stage === 'drills') {
    const drill = activeLesson.drills[drillIdx];
    return h('div', { className: 'evo-stage-actions' },
      h('progress',{max:activeLesson.drills.length,value:drillIdx+Number(drillSolved),'aria-label':'תרגילים שהושלמו'}),
      drillSolved
        ? h('button', { className: 'primary', 'data-course-next-drill': 'true', onClick: onNextDrillOrSparring },
            drillIdx + 1 < activeLesson.drills.length ? 'לתרגיל הבא ←' : 'לשלב 3: מיני-ספארינג ←')
        : null
    );
  }
  if (stage === 'sparring') {
    return h('div', { className: 'evo-stage-actions' },
      h('p', { className: 'muted' }, `מטרה מאומתת: ${activeLesson.sparringGoalHe}`),
      h('p', { className: 'muted' }, `מהלכים נקיים: ${sparMoves} / ${activeLesson.sparringMovesTarget} (טעות חומרית נחסמת ולא נספרת)`),
      onLaunchSparringBot && teacherBotObj && h('button', {
        className: 'evo-action-btn',
        onClick: () => onLaunchSparringBot(teacherBotObj, activeLesson.sparringFen, activeLesson.playerSide),
      }, 'פתח משחק מלא מול המורה מעמדה זו ⚔️')
    );
  }
  return h('div', { className: 'evo-done-card', 'data-course-lesson-done': 'true' },
    h('strong', null, '✅ השיעור הושלם ונשמר בחשבון!'),
    h('p', { className: 'muted' }, `תרגילים שנפתרו: ${stats.correct} · שגיאות תרגול: ${stats.mistakes} · ספארינג מאומת הושלם.`),
    h('p', { className: 'evo-advice' }, '📈 ', formatFollowUpProgressHe(followUp)),
    h('button', { className: 'primary', onClick: onBackToList }, 'חזרה לרשימת השיעורים ←')
  );
}

function LessonWorkspaceView({
  activeCourse, activeLesson, stage, drillIdx, boardFen, arrows, feedback, drillSolved, sparMoves, stats,
  line, marked, hint, decisionControls, decision, reduced, followUp, teacherBotObj, onBackToCourse, onDrillMove, onSparringMove, onStartDrills, onNextDrillOrSparring, onLaunchSparringBot,
}: any) {
  const h = (globalThis as any).React.createElement;
  React.useEffect(()=>{window.scrollTo(0,0);},[stage,drillIdx]);
  return h('section', { className: 'evo-lesson-workspace'+(reduced?' still':''),'data-verdict':decision, 'data-evo-lesson-stage': stage },
    h('div', { className: 'evo-lesson-toolbar' },
      h('button', { className:'course-exit', onClick: onBackToCourse }, 'חזרה לקורס'),
      h('div', null,
        h('strong', null, `${activeCourse.teacherPiece} ${stage==='drills'&&activeLesson.originKind!=='base-training'?'תיקון מהמשחק שלך':activeLesson.titleHe}`),
        h('small', { className: 'muted' }, `${activeCourse.teacherNameHe} (הדמיה) · ${activeLesson.originBadgeHe || 'אימון בסיס'}`)
      ),
      h('div', { className: 'evo-stage-pills' },
        h('span', { className: 'evo-stage-pill ' + (stage === 'inspect' ? 'active' : 'done') }, '1. עמדה וחצים'),
        h('span', { className: 'evo-stage-pill ' + (stage === 'drills' ? 'active' : stage === 'sparring' || stage === 'done' ? 'done' : '') }, `2. תרגילים (${Math.min(drillIdx + 1, activeLesson.drills.length)}/${activeLesson.drills.length})`),
        h('span', { className: 'evo-stage-pill ' + (stage === 'sparring' ? 'active' : stage === 'done' ? 'done' : '') }, '3. מיני-ספארינג')
      )
    ),
    h('div', { className: 'evo-lesson-grid' },
      h(CourseBoard, {
        fen: boardFen, correctSquare:stage==='drills'?marked?.correctSquare:undefined,
        wrongSquare:stage==='drills'?marked?.wrongSquare||(decision==='mistake'&&boardFen!==activeLesson.drills[drillIdx].fen?line[0]?.slice(2,4):undefined):undefined,
        hintSquare:stage==='drills'&&decision==='question'&&hint===1?activeLesson.drills[drillIdx].acceptedUci[0].slice(0,2):undefined,
        orientation: stage === 'drills' ? activeLesson.drills[drillIdx].playerSide : activeLesson.playerSide,
        arrows,
        interactive: stage === 'drills' || stage === 'sparring',
        onUserMove: stage === 'drills' ? onDrillMove : onSparringMove,
      }),
      h('aside', { className: 'evo-card evo-lesson-panel' },
        h('div', { className: 'evo-teacher-bubble', role: 'status', 'aria-live': 'polite' },
          h(Owl,{kind:decision==='correct'?'best':decision,loading:decision==='checking',lang:'he'}),
          h('div',null,h('span', { className: 'evo-teacher-tag' }, `${activeCourse.teacherPiece} ${activeCourse.teacherNameHe} (הדמיה)`),
          h('p', null, feedback))
        ),
        stage==='drills'&&decisionControls,
        h(LessonStageControls, {
          stage, activeLesson, drillIdx, drillSolved, sparMoves, stats, followUp, teacherBotObj,
          onStartDrills, onNextDrillOrSparring, onLaunchSparringBot, onBackToList: onBackToCourse,
        })
      )
    )
  );
}

function CoursePageShell({ Brand, LangButton, onBack, isOffline, launchError, canFinishPractice, onFinish, children }) {
  const h = (globalThis as any).React.createElement;
  const practiceAction = canFinishPractice && h('button', {
    className: 'primary', 'data-complete-practice': true, onClick: onFinish,
  }, 'סיים את השיעור והתחל מעקב');
  return h('div', { className: 'app-shell', dir: 'rtl', 'data-evo-courses-page': 'true' },
    h('header', { className: 'topbar' },
      h(Brand, { section: 'קורסי הבוטים · DNA' }),
      h('div', { className: 'top-actions' }, h(LangButton), h('button', { onClick: onBack }, 'חזרה לארכיון'))
    ),
    h('main', { className: 'content evo-courses-main' },
      launchError && h('p',{role:'alert'},launchError),
      practiceAction,
      h('section', { className: 'hero-row evo-courses-hero' },
        h('div', null,
          h('span', { className: 'archive-eyebrow' }, 'HYBRID DNA-DRIVEN BOT COURSES'),
          h('h1', null, 'קורסים אישיים מה-DNA שהבוטים מלמדים'),
          h('p', { className: 'muted' }, 'בשיעור אישי מתרגלים עמדה מהמשחקים שלך, ממשיכים מול מורה ועוקבים אחרי עשרה משחקים שבהם חזרה ההזדמנות.')
        )
      ),
      isOffline && h('div', { className: 'evo-offline-banner', role: 'status' }, '📡 מצב אופליין — אפשר להמשיך ולסיים שיעורים שכבר נטענו; ההתקדמות תסתנכרן אוטומטית כשתחזור לרשת.'),
      children
    )
  );
}

export function BotCoursesPage({
  PracticeLine,MateCourse,
  bots, dnaReport, tiltReport, evolutionState, authUser, isOffline, onBack, entry, onEntered,
  onLaunchSparringBot, onMicroStepComplete, onUpdateEvolutionState, analyzePosition, Brand, LangButton,
}: {
  PracticeLine?: typeof import('./practice-line.js').PracticeLine;
  MateCourse?: typeof import('./mate-course.js').MateCourse;
  entry?: string; onEntered?: () => void; bots: any[]; dnaReport?: any; tiltReport?: TiltClockReport | null; evolutionState?: UserEvolutionState | null;
  authUser?: { id?: string } | null; isOffline?: boolean; onBack: () => void;
  onLaunchSparringBot?: (teacherBot: any, startFen: string, side: 'white' | 'black') => void;
  analyzePosition?: (...args: any[]) => Promise<any>;
  onMicroStepComplete?: () => void;
  onUpdateEvolutionState?: (updater: (prev: UserEvolutionState) => UserEvolutionState) => void;
  Brand: any; LangButton: any;
}) {
  const ReactObj = (globalThis as any).React;
  const h = ReactObj.createElement;
  const { useState, useMemo, useRef, useEffect } = ReactObj;
  const ChessCtor = (globalThis as any).ChessLib?.Chess;
  const userId = authUser?.id || null;

  const journal=useLearning(userId);
  const [topic,setTopic]=useState('');
  const [manual,setManual]=useState('');
  const started=useRef(Date.now());
  const repeated=useRef(false);
  const [filter,setFilter]=useState({color:'',opponent:'',opening:''});
  const filtering=Object.values(filter).some(Boolean);
  const games=evolutionState?.courseGames||[];
  const filtered=useMemo(()=>games.filter(g=>g.split==='train'&&Object.entries(filter).every(([key,val])=>!val||g.origin?.[key]===val)),[games,filter]);
  const ranked = useMemo(
    () => buildPersonalizedBotCourses(filtering
      ? {bots,courseGames:filtered,personalMistakes:[],ChessCtor}
      : {dnaReport, tiltReport, bots, evolutionState, courseGames:games, ChessCtor}),
    [dnaReport, tiltReport, bots, evolutionState,filtered,filtering]
  );
  const matches=topic.trim()?ranked.filter(c=>topicMatch(c,topic)>0):[];
  const courses=topic.trim()?[...ranked].sort((a,b)=>topicMatch(b,topic)-topicMatch(a,topic)):ranked;
  const filters=h('section',{className:'evo-card course-filters'},
    h('strong',null,'בחירת משחקים לתרגול'),
    h('label',null,'מה תרצה לתרגל?',h('input',{type:'search',value:topic,maxLength:100,placeholder:'למשל סיומי צריח או מזלג',
      onChange:e=>{setTopic(e.target.value);setManual('');}})),
    topic.trim()&&h('p',{role:'status'},matches.length?'התאמה לנושא · '+courses[0].titleHe:'אין שיעור תואם במאגר. אפשר לבחור נושא מהרשימה.'),
    h('small',null,'הסדר מתחשב בשכיחות, בגודל המדגם ובחומרת הטעויות. אפשר לבחור קורס ידנית.'),
    ...[['color','צבע'],['opponent','יריב'],['opening','פתיחה או וריאציה']].map(([key,label])=>{
      const values=Array.from(new Set<string>(games.filter(g=>g.split==='train').map(g=>g.origin?.[key]).filter(v=>typeof v==='string'&&v))).sort();
      return h('label',{key},label,h('select',{value:filter[key],onChange:e=>{setManual('');setFilter({...filter,[key]:e.target.value});}},
        h('option',{value:''},'הכול'),...values.map(v=>h('option',{key:v,value:v},key==='color'?(v==='white'?'לבן':'שחור'):v))));
    }),
    h('p',{role:'status'},filtered.length+' משחקי אימון. אפשר לשלב מסננים ולבחור נושא בהמשך. כשאין מספיק ראיות מוצג שיעור בסיס.'),
    (filtering||topic)&&h('button',{onClick:()=>{setManual('');setTopic('');setFilter({color:'',opponent:'',opening:''});}},'ניקוי מסננים'));
  const [branch,setBranch]=useState('');
  const [mateCourse,setMateCourse]=useState(false);
  const [localProgress, setLocalProgress] = useState(() => evolutionState?.courseProgress || loadCourseProgress(userId));
  const progress: CourseProgressMap = evolutionState?.courseProgress || localProgress;
  const followUps: LessonFollowUpTracker[] = evolutionState?.lessonFollowUps || [];

  const activeCourseId=manual||courses[0]?.id;
  const setActiveCourseId=setManual;
  const [lockedLesson, setLockedLesson] = useState(null as CourseLesson | null);
  const [launchError,setLaunchError]=useState('');
  const [stage, setStage] = useState('inspect' as CourseStage);
  const [drillIdx, setDrillIdx] = useState(0);
  const [boardFen, setBoardFen] = useState('');
  const [arrows, setArrows] = useState([] as BoardArrow[]);
  const [feedback, setFeedback] = useState('');
  const audio=useLessonAudio();
  const [line,setLine]=useState([]);
  const [decision,setDecision]=useState('question');
  const [hint,setHint]=useState(0);
  const [marked,setMarked]=useState(null as {correctSquare?:string;wrongSquare?:string}|null);
  const [drillSolved, setDrillSolved] = useState(false);
  const [stats, setStats] = useState({ correct: 0, mistakes: 0 });
  const [sparMoves, setSparMoves] = useState(0);
  const sparBaselineMatRef = useRef(0);
  const alternativeVerifyRef = useRef(0);

  const activeCourse = courses.find(c => c.id === activeCourseId) || courses[0];
  // Never silently substitute another bot: the lesson's pinned teacher is part
  // of its contract and a missing exact version must stay unavailable.
  const pinned = evolutionState?.inProgressLesson;
  const teacherBotObj = (lockedLesson && pinned?.lessonId === lockedLesson.id && pinned.teacherSnapshot) || (bots || []).find((b: any) => b.id === activeCourse?.teacherBotId || b.slug === activeCourse?.teacherBotId);

  const saveInProgress = (lesson: CourseLesson | null, st: 'inspect' | 'drills' | 'sparring', idx: number, fen?: string, changes: Partial<InProgressLessonSnapshot> = {}) => {
    onUpdateEvolutionState?.(prev => ({
      ...prev,
      inProgressLesson: lesson ? { ...(prev.inProgressLesson?.lessonId === lesson.id ? prev.inProgressLesson : {}), courseId: activeCourse.id, lessonId: lesson.id, stage: st, drillIdx: idx, savedAt: new Date().toISOString(), lessonTitleHe: lesson.titleHe, boardFen: fen, lessonSnapshot: lesson, teacherBotId: activeCourse.teacherBotId, teacherSnapshot:teacherBotObj, drillSolved, stats, sparMoves, baselineMaterial: sparBaselineMatRef.current, ...changes } : null,
      updatedAt: new Date().toISOString(),
    }));
  };

  const openLesson = (lesson: CourseLesson) => {
    alternativeVerifyRef.current += 1;
    setMarked(null);setLockedLesson(lesson);setDecision('question');setLine([]);setStage('inspect'); setDrillIdx(0); setBoardFen(lesson.inspectFen);
    setArrows(lesson.inspectArrows); setFeedback(lesson.inspectExplanationHe); setDrillSolved(false);
    setStats({ correct: 0, mistakes: 0 }); setSparMoves(0); saveInProgress(lesson, 'inspect', 0, lesson.inspectFen,{drillSolved:false,stats:{correct:0,mistakes:0},sparMoves:0,courseBotGame:undefined});
  };

  const resumeInProgress = (snapshot: InProgressLessonSnapshot) => {
    const pinned = snapshot.lessonSnapshot as CourseLesson | undefined;
    const c = courses.find(x => x.id === snapshot.courseId);
    const lesson = pinned || c?.lessons.find(x => x.id === snapshot.lessonId);
    if (!lesson) return;
    alternativeVerifyRef.current += 1;
    setActiveCourseId(snapshot.courseId); setLockedLesson(lesson); setStage(snapshot.stage);
    started.current=Date.now();repeated.current=snapshot.decision?.kind==='mistake';
    setMarked(null);setDrillIdx(snapshot.drillIdx); setBoardFen(snapshot.boardFen || lesson.inspectFen); setArrows([]);
    const prior=snapshot.stage==='drills'?snapshot.decision:null;
    setLine(prior?.line||[]);setHint(Math.min(prior?.hint||0,2));
    if(prior?.kind==='question'&&prior.hint>=2){
      const [from,to]=lesson.drills[snapshot.drillIdx].bestArrow;
      setArrows([{from,to,who:'me'}]);
    }setDecision(prior?.kind||'question');
    setFeedback(prior?.feedback||(snapshot.stage==='drills'?lesson.drills[snapshot.drillIdx]?.promptHe:lesson.inspectExplanationHe)); setDrillSolved(Boolean(snapshot.drillSolved));
    setStats(snapshot.stats || { correct: 0, mistakes: 0 }); setSparMoves(snapshot.sparMoves || 0);
    sparBaselineMatRef.current = snapshot.baselineMaterial || 0;
  };

  useEffect(() => {
    if (entry==='resume' && pinned) resumeInProgress(pinned);
    if (entry==='leading' && courses[0]) openLesson(courses[0].lessons[0]);
    if (entry && entry!=='list') onEntered?.();
    return () => { alternativeVerifyRef.current++; };
  }, []);
  const openDrill = (index: number, retry=false) => {
    repeated.current=retry;started.current=Date.now();
    if (!lockedLesson) return;
    const drill = lockedLesson.drills[index];
    alternativeVerifyRef.current++;setLine([]);setHint(0);setDecision('question');
    setMarked(null);setStage('drills'); setDrillIdx(index); setBoardFen(drill.fen); setArrows([]); setFeedback(drill.promptHe); setDrillSolved(false);
    saveInProgress(lockedLesson, 'drills', index, drill.fen, {drillSolved:false,decision:undefined});
  };

  const handleDrillMove = (from: string, to: string, typed?:string): boolean => {
    if (!lockedLesson || !ChessCtor || drillSolved || decision!=='question') return false;
    const drill = lockedLesson.drills[drillIdx];
    const pawn = new ChessCtor(drill.fen).get(from)?.type === 'p';
    const promotion = typed!==undefined?typed:pawn && /[18]$/.test(to) ? (window.prompt('לאיזה כלי לקדם? q / r / b / n', 'q') || '').toLowerCase() : '';
    const move = from + to + promotion;
    const result = evaluateDrillMove(drill,move,ChessCtor);
    if (!result.legal) return false;
    const token = ++alternativeVerifyRef.current;
    setDecision('checking');setFeedback('בודק את המסע ואת התגובה…');
    checkDecision(ChessCtor,analyzePosition,drill.fen,move,drill.acceptedUci[0],drill.originalUci).then(d=>{
      if(token!==alternativeVerifyRef.current)return;
      const correct=d.kind==='correct'||d.kind==='alternative';
      if(d.kind==='uncertain'||(!correct&&result.correct))throw Error('conflict');
      const at=Date.now();
      journal.save(lessonTask(activeCourse.id,lockedLesson),{at,ms:Math.max(0,at-started.current),first:!repeated.current,step:drillIdx,hint,kind:d.kind});
      const updatedStats={correct:stats.correct+Number(correct),mistakes:stats.mistakes+Number(!correct)};
      const label=d.kind==='alternative'?'חלופה טובה':correct?'נכון':'טעות';
      const message=label+' · '+d.text;
      const sequence=[d.move.uci,...(d.reply?[d.reply.uci]:[])];
      setMarked(correct?{correctSquare:d.move.to}:{wrongSquare:d.move.to});setBoardFen(d.move.fenAfter);setArrows([]);setFeedback(message);audio.cue(d.kind);
      const showReply=()=>{
        if(token!==alternativeVerifyRef.current)return;
        if(d.reply&&correct)setMarked(null);
        const last=d.reply||d.move;
        setArrows([{from:last.from,to:last.to,who:d.reply?'opp':'me'}]);
        setLine(sequence);setStats(updatedStats);setDecision(d.kind);setDrillSolved(correct);setBoardFen(d.fen);
        saveInProgress(lockedLesson,'drills',drillIdx,d.fen,{stats:updatedStats,drillSolved:correct,decision:{kind:d.kind,feedback:message,hint,line:sequence}});
      };
      if(d.reply)setTimeout(showReply,800);else showReply();
    }).catch(()=>{
      if(token!==alternativeVerifyRef.current)return;
      setDecision('question');setFeedback('הבדיקה לא הכריעה. הניסיון לא נספר. אפשר לנסות שוב.');
    });
    return typed!==undefined;
  };

  const currentDrill=lockedLesson?.drills[drillIdx];
  const showHint=()=>{
    const hints=decisionHints(ChessCtor,currentDrill.fen,currentDrill.acceptedUci[0]);
    const message=hints[hint];
    if(!message)return;
    setHint(hint+1);setFeedback(message);
    if(hint===1)setArrows([{from:currentDrill.bestArrow[0],to:currentDrill.bestArrow[1],who:'me'}]);
    saveInProgress(lockedLesson,'drills',drillIdx,currentDrill.fen,{decision:{kind:'question',feedback:message,hint:hint+1}});
  };
  const decisionControls=currentDrill&&h('div',{className:'evo-stage-actions'},
    line.length>0&&h(DecisionLine,{Chess:ChessCtor,fen:currentDrill.fen,moves:line,shown:boardFen,onSelect:(f,m)=>{
      setMarked(null);setBoardFen(f);setArrows(m?[{from:m.from,to:m.to,who:m.color===currentDrill.fen.split(' ')[1]?'me':'opp'}]:[]);
    }}),
    h('small',null,'הצד שלך · '+(currentDrill.playerSide==='white'?'לבן':'שחור')),
    decision==='question'&&h(MoveEntry,{onMove:u=>handleDrillMove(u.slice(0,2),u.slice(2,4),u.slice(4))}),
    decision==='question'&&h('button',{disabled:hint>=2,onClick:showHint},hint>=2?'הרמזים הוצגו':'רמז '+(hint+1)+' מתוך 2'),
    decision==='mistake'&&h('button',{className:'primary',onClick:()=>openDrill(drillIdx,true)},'נסה שוב מעמדת המקור'),
    decision==='alternative'&&h('button',{onClick:()=>{
      const nextStats={...stats,correct:Math.max(0,stats.correct-1)};
      setStats(nextStats);openDrill(drillIdx,true);
      saveInProgress(lockedLesson,'drills',drillIdx,currentDrill.fen,{drillSolved:false,decision:undefined,stats:nextStats});
    }},'חזור וחפש את מסע השיעור'),
    PracticeLine&&line.length>0&&decision!=='checking'&&h('button',{onClick:()=>setBranch(boardFen)},'חקירת העמדה'),
    audio.controls);

  const nextDrillOrSparring = () => {
    if (!lockedLesson) return;
    if (drillIdx + 1 < lockedLesson.drills.length) {
      openDrill(drillIdx + 1);
      return;
    }
    const init = initSparringPosition(lockedLesson.sparringFen, lockedLesson.playerSide, activeCourse.teacherNameHe, ChessCtor);
    sparBaselineMatRef.current = init.baselineMaterial;
    setStage('sparring'); setBoardFen(init.fen); setArrows(init.botOpeningArrow ? [init.botOpeningArrow] : []);
    setSparMoves(0); setFeedback(`${init.feedbackHe} ${lockedLesson.sparringGoalHe}`); saveInProgress(lockedLesson, 'sparring', drillIdx, init.fen,{drillSolved:false,sparMoves:0});
  };

  const finishLesson = () => {
    if (!lockedLesson) return;
      const nextProg = markLessonCompleted(progress, activeCourse.id, lockedLesson.id, { drillsCorrect: stats.correct, drillsMistakes: stats.mistakes, sparringCompleted: true });
      setLocalProgress(nextProg); saveCourseProgress(nextProg, userId);
      const fu = createLessonFollowUpEvent(activeCourse.id, lockedLesson.id, lockedLesson.weaknessTag || activeCourse.weaknessTag || 'hanging-pieces-tactics', lockedLesson.sourceSpeed as any, lockedLesson.sourceOpportunityCount || 0, lockedLesson.sourceErrorGameCount || 0);
      onUpdateEvolutionState?.(prev => ({
        ...prev, revision: (prev.revision || 0) + 1, courseProgress: nextProg, inProgressLesson: null,
        lessonFollowUps: [...(prev.lessonFollowUps || []).filter(f => !(f.courseId === fu.courseId && f.lessonId === fu.lessonId)), fu],
        updatedAt: new Date().toISOString(),
      }));
      setStage('done'); onMicroStepComplete?.();
  };

  const handleSparringMove = (from: string, to: string): boolean => {
    if (!lockedLesson || !ChessCtor) return false;
    const res = evaluateSparringMove({
      fen: boardFen, from, to, playerSide: lockedLesson.playerSide, baselineMaterial: sparBaselineMatRef.current,
      cleanMovesSoFar: sparMoves, targetMoves: lockedLesson.sparringMovesTarget, goalKind: lockedLesson.sparringGoalKind || 'keep-material',
      teacherNameHe: activeCourse.teacherNameHe, ChessCtor,
    });
    if (!res.legal) return false;
    setArrows(res.arrows); setFeedback(res.feedbackHe);
    if (!res.accepted) return false;
    setBoardFen(res.nextFen); setSparMoves(res.cleanMoves); saveInProgress(lockedLesson, 'sparring', drillIdx, res.nextFen,{sparMoves:res.cleanMoves});
    if (res.completed) finishLesson();
    return true;
  };

  const canFinishPractice = stage === 'sparring' && lockedLesson && pinned?.courseBotGame?.moves.some(
    move => move.color === (lockedLesson.playerSide === 'white' ? 'w' : 'b')
  );
  return h(CoursePageShell, { Brand, LangButton, onBack, isOffline, launchError, canFinishPractice, onFinish: finishLesson },
      journal.failed&&h('p',{role:'alert'},'יומן החזרות לא נשמר במכשיר. אפשר להמשיך בתרגול.'),
      branch&&PracticeLine&&currentDrill?h(PracticeLine,{fen:branch,Chess:ChessCtor,analyze:analyzePosition,
        side:currentDrill.fen.split(' ')[1],free:decision==='mistake',label:'חזרה לתרגיל',back:()=>setBranch('')}):
      !lockedLesson
        ? mateCourse?h(ReactObj.Fragment,null,
            h('button',{className:'course-exit',onClick:()=>setMateCourse(false)},'חזרה לקורסים'),
            h(MateCourse,{key:userId,userId}))
          : h(ReactObj.Fragment,null,
            MateCourse&&h('button',{className:'primary',onClick:()=>setMateCourse(true)},'קורס סיומים · מט ב־1 עד 5'),
            filters,h(CourseListView, {journal,
            courses, activeCourse, progress, followUps, inProgressLesson: evolutionState?.inProgressLesson || null,
            onSelectCourse: (id: string) => { setActiveCourseId(id); setLockedLesson(null); }, onOpenLesson: openLesson,
            onResume: resumeInProgress,
          }))
        : h(LessonWorkspaceView, {
            line,marked,hint,decisionControls,decision,reduced:audio.reduced, activeCourse, activeLesson: lockedLesson, stage, drillIdx, boardFen, arrows, feedback, drillSolved, sparMoves, stats,
            followUp: followUps.find(f => f.courseId === activeCourse?.id && f.lessonId === lockedLesson.id) || null,
            teacherBotObj, onBackToCourse: () => {alternativeVerifyRef.current++;setLockedLesson(null);}, onDrillMove: handleDrillMove, onSparringMove: handleSparringMove,
            onStartDrills: () => openDrill(0), onNextDrillOrSparring: nextDrillOrSparring, onLaunchSparringBot: onLaunchSparringBot && (async(teacher,fen,side)=>{setLaunchError('');try{await onLaunchSparringBot(teacher,pinned?.courseBotGame?.reachedFen || boardFen || fen,side);}catch{setLaunchError('טעינת גרסת האימון השמורה נכשלה. אפשר לנסות שוב.');}}),
          })
  );
}
