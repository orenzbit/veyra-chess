import { Drawer, Progress } from './dashboard.js';
import { DailyPanel } from './daily-panel.js';
import { MoveDetails } from './move-details.js';
import {reviewClocks,replayClock,recoverClocks,timeHint} from './review-clock.js';
import {reviewResult} from './review-result.js';
import {ReviewArrowLegend,reviewMarks} from './review-controls.js';
import {Owl} from './owl.js';
import { launchCoursePractice, saveCourseGamePosition } from './course-practice-game.js';
import { chooseOrenPlusMove } from './oren-plus.js';
import { chooseBotMoveAsync as chooseBotMove, cancelBotMove, botMoveOnPage } from './bot-worker-client.js';
import { botBudgetMs, botThinkingDelayMs, botNow } from './bot-time.js';
import { startPuzzlesAfterDna, dnaPuzzleStatus } from './dna-puzzles.js';
import { getLang, setLang, toggleLang, installDomTranslator, TERMS_VERSION, PRIVACY_VERSION, EFFECTIVE_DATE } from './i18n.js';
import { fetchArchiveGames, DEMO_ARCHIVE_GAME, saveArchiveCache, loadArchiveCache } from './game-archive.js';
import { isBookPrefix, analyzeGameMoves, ReviewAnalysisError, computeReviewSummary, reviewScoreText } from './review-metrics.js';
import { sacrificeBadge } from './sacrifice-badge.js';
import { mergeAccountState } from './account-sync.js';
import { confirmedDnaSave, prepareDailyCache, cachedReview, buildSavedDnaReport, extractClockTags, dnaClockSeconds } from './dna-shared.js';
import { DNA_ENGINE_VERSION, DNA_ANALYSIS_SCHEMA_VERSION, normalizePgnForDnaFingerprint, selectLatestDnaGames } from './chess-dna.js';

import { BaseMinuteTableSection } from './time-control-table.js';
import { buildDnaStatisticsOverview } from './dna-statistics.js';
import { buildHeadlineStatistics, loadIncludeBullet, saveIncludeBullet } from './stats-filter.js';
import { BulletToggle, BulletExcludedNote, BulletOnlyEmptyState } from './stats-bullet-toggle.js';
import { WeeklyProgressSection } from './weekly-progress-section.js';
import { ChessClockPage } from './chess-clock.js';
import {PracticeLine} from './practice-line.js';
import {MateCourse} from './mate-course.js';
import { PuzzlesPage, readBest as readPuzzleBest, writeBest as writePuzzleBest } from './puzzle-page.js';
import { BlindfoldTrainingPage } from './blindfold-page.js';
import { copyGameWithHistory } from './game-copy.js';
import { LegendsPage } from './legends-page.js';
import { OpeningWinRateTable, AcplCard } from './stats-secondary-ui.js';
import { startingGame, botAtLevel, botStartFromQuery } from './bot-start-position.js';
import { OpeningTrapCard, OpeningTrapBanner, botTrapNotice, trapMoveMark } from './opening-trap-card.js';
import { coreLines } from './opening-core.mjs';
import { OpeningSession } from './opening-session.js';
import { OpeningLearn } from './opening-learn.js';
import { applyOpponentMove, applyVerdict as loopVerdict, createLoop, currentPly, decisionsLeft, earnsLearnedMark, hintText, isUserTurn, loopProgress, nextRecommended, recommendedOrder, requestHint, shouldReveal, stageDecisions } from './opening-loop.js';
import { enableQuizBoardInput, openingBoardExtensions } from './opening-board-input.js';
import { legalMoveHints } from './legal-move-hints.js';
import { attachQuizBoardKeyboard, drawLoopMarkers } from './opening-board-input.js';
import { createOpeningStreakClient, type OpeningStreakUpdate } from './opening-streak.js';
import { DailyStreakPage } from './daily-streak-page.js';
import { AnalyzeYourselfPage } from './analyze-yourself-page.js';
import { LearnPage, InstantPractice } from './learn-page.js';
import { normalizeLearnProgress, localDateKey } from './learn-progress.js';
import { instantDrills, addMistakes, mistakesFromGame, normalizeMistakeReview } from './mistake-review.js';
import { HomePage, type HomeBoardFactory, type HomeDestination } from './home-page.js';
import { OfflineRequiredPage, saveOfflineSession, readOfflineSession, clearOfflineSession, isNetworkFailure, showOfflineBanner, offlineLogoutText } from './offline-session.js';
import { FenBox } from './fen-box.js';
import { positionAfterPly as replayPositionAfterPly } from './replay.js';
import { TrapCheck } from './practical-trap.js';
import { ReviewChart, reviewPoint } from './review-chart.js';
import { timelineMark } from './timeline-marks.js';
import { decisiveMoments } from './decisive-moments.js';
import { DecisiveMomentsPanel } from './decisive-moments-panel.js';
import { weeklyReport, localToday } from './weekly-report.js';
import { dailyBatch, DAILY_REVIEW_MAX_GAMES, yesterdayLocalDate, selectYesterdayGames, classifyDailyCandidates, uniqueDailyGames, rankDailyGames } from './daily-review.js';
import { WeeklyReportCard } from './weekly-report-card.js';
import { explainBestMove, engineLine, reviewMoveExplanation, type CoachExplanation } from './coach-explain.js';
import { CoachExplainPanel, coachBoardView } from './coach-explain-panel.js';
import { drawBoardArrows, drawBoardArrowsAligned, reviewArrows } from './board-arrows.js';
import { DnaTiltClockSection, analyzeTiltAndClock, collectTiltClockGames } from './dna-tilt-clock.js';
import { DEFAULT_DNA_CUSTOM_COUNTS, DnaCustomCountsBar, DnaWorkerPool, batchItems, computeEarlyStopFetchLimit, executeFastDnaScan } from './dna-fast-scan.js';
import { normalizeDnaCustomCounts } from './chess-dna.js';
import { PastYouBotPanel, chooseAdaptiveBotMove } from './past-you-bot.js';
import { courseGameSplit, stableCourseGameId } from './course-game-identity.js';
import { buildPersonalizedBotCourses, BotCoursesPage } from './bot-courses.js';
import { DailyMicroLoopCard, BlunderRewindPanel, createCoachLifelineState, consumeCoachLifeline, evaluateBotMoveGuard, isMicroMissionCompleted, extractBlunderRewindCandidates, type ActiveMicroMission } from './training-modes.js';
import { recordCourseScan } from './evolution-store.js';
import { usePlayerEvolution } from './use-player-evolution.js';
import { diagnoseMistake, summarizeGame, MISTAKE_CLASSES, type Diagnosis } from './coach-words.js';
import { CoachMistake, CoachSummary, CoachGood, hebrewWithMoves, type SummaryState } from './coach-words-panel.js';
import { diagnoseGood, goodCandidate, summarizeReview, GOOD_CLASSES, type GoodDiagnosis } from './coach-good.js';
import { extendLine, lookaheadLine, LOOKAHEAD_PLIES } from './coach-lookahead.js';
import { trickyBoardBadge, trickyBadge, moveClassBadge, moveClassBadgeHtml, moveClassBadgeProps, moveClassLabel } from './move-class-style.js';
import { getExpertForOpening, buildBotTrainingRepertoire } from './opening-bot-map.js';
import { BOT_GROUPS, type BotGroupId, getBotGroup, groupBots, botGroupLabel, botGroupDescription, getDefeatedBots, recordDefeatedBot } from './bot-groups.js';
import { createDialogueTracker, detectMoveEvent, detectGameEndEvent, selectDialogueBubble, bubbleText, readDialogueMuted, writeDialogueMuted } from './bot-dialogue.js';
const Chess = (window as any).ChessLib.Chess;
const Chessboard = (window as any).ChessBoardLib.Chessboard;
const COLOR = (window as any).ChessBoardLib.COLOR;
const BORDER_TYPE = (window as any).ChessBoardLib.BORDER_TYPE;

const h = React.createElement;
const {useEffect,useRef,useState} = React;

const BOT_MANIFEST_URL = '/data/bots/index.json';
const SUPPORT_EMAIL = 'orennzb@gmail.com';
const BOT_PROGRESS_KEY = 'tabia_bot_unlocked_index';
const ADAPTIVE_OPT_IN_KEY = 'tabia_adaptive_opt_in';
const ACCOUNT_SYNC_OWNER_KEY = 'veyra_sync_owner_v1';
const LEARN_PROGRESS_KEY = 'veyra_learning_path_v1';
const MISTAKE_REVIEW_KEY = 'veyra_mistake_review_v1';
function readMistakeReview(){try{return normalizeMistakeReview(JSON.parse(localStorage.getItem(MISTAKE_REVIEW_KEY)||'{}'));}catch{return {items:[]};}}
function readLearnProgress(){try{return normalizeLearnProgress(JSON.parse(localStorage.getItem(LEARN_PROGRESS_KEY)||'{}'));}catch{return normalizeLearnProgress({});}}
const ADMIN_ROUTE = '#/x-owner';

async function postJson(url, body) {
  try { const r=await fetch(url,{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify(body)}); const data=await r.json().catch(()=>({})); return {ok:r.ok,status:r.status,data}; }
  catch(error){ return {ok:false,status:0,data:{error:String(error?.message||error)}}; }
}
// Set by the Google sign-in redirect (/?auth=google_...), read once by the auth screens.
function googleReturn() { try { const v = new URLSearchParams(location.search).get('auth') || ''; return /^google_[a-z_]+$/.test(v) ? v : ''; } catch { return ''; } }
async function getJson(url) {
  try { const r=await fetch(url,{credentials:'same-origin',cache:'no-store'}); const data=await r.json().catch(()=>({})); return {ok:r.ok,status:r.status,data}; }
  catch(error){ return {ok:false,status:0,data:{error:String(error?.message||error)}}; }
}
async function dnaRequest(url: string,options: {method?: string; timeoutMs?: number; body?: unknown} = {}){
  const controller=new AbortController();
  const timeoutMs=Math.max(1000,Math.min(60000,Number(options.timeoutMs)||20000));
  const timer=setTimeout(()=>controller.abort(),timeoutMs);
  try{
    const method=options.method||'GET';
    const response=await fetch(url,{
      method,credentials:'same-origin',cache:'no-store',signal:controller.signal,
      headers:method==='GET'?undefined:{'content-type':'application/json'},
      body:method==='GET'?undefined:JSON.stringify(options.body||{}),
    });
    const data=await response.json().catch(()=>({}));
    return {ok:response.ok,status:response.status,data};
  }catch(error){
    return {ok:false,status:0,data:{error:controller.signal.aborted?'בקשת DNA חרגה ממגבלת הזמן. אפשר לנסות שוב.':String(error?.message||error)}};
  }finally{clearTimeout(timer);}
}
// Upper bound only guards corrupt storage; the real limit is the roster size (recordBotWin clamps to bots.length-1).
const BOT_PROGRESS_MAX=199;
function getBotUnlockedIndex(){const raw=Number(localStorage.getItem(BOT_PROGRESS_KEY));return Number.isFinite(raw)?Math.max(0,Math.min(BOT_PROGRESS_MAX,Math.floor(raw))):0;}
function setBotUnlockedIndex(v){const n=Math.max(0,Math.min(BOT_PROGRESS_MAX,Math.floor(v)));localStorage.setItem(BOT_PROGRESS_KEY,String(n));try{const p=JSON.parse(localStorage.getItem('veyra_progress_v1')||'{}');p.bot=Math.max(Number(p.bot)||0,n);localStorage.setItem('veyra_progress_v1',JSON.stringify(p));}catch{}}
function isAdaptiveOptedIn(){return localStorage.getItem(ADAPTIVE_OPT_IN_KEY)==='1';}
function setAdaptiveOptIn(v){localStorage.setItem(ADAPTIVE_OPT_IN_KEY,v?'1':'0');}
async function telemetry(type,payload={}){if(!isAdaptiveOptedIn())return;await postJson('/api/telemetry',{type,payload});}
async function adaptiveSignal(signal){if(!isAdaptiveOptedIn())return;await postJson('/api/adaptive',signal);}

function clamp(n,a,b){return Math.max(a,Math.min(b,n));}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function sideName(c){return c==='w'?'לבן':'שחור';}
function normalizeBotList(list){return list.map(bot=>({...bot,id:bot.id||bot.slug,slug:bot.slug||bot.id,quips:Array.isArray(bot.quips)?bot.quips:[]}));}
function botStageLabel(tier){return ['מתחיל','מתקדם','מומחה','רב־אמן'][Math.max(0,Math.min(3,Number(tier)||0))];}
function chooseBotQuip(bot,game,move){const archive=bot?.phraseArchive||{};const board=typeof game?.board==='function'?game.board():[];const pieces=Array.isArray(board)?board.flat().filter(Boolean).length:32;const category=game.isCheckmate()||game.isCheck()?'threat':move?.captured?'tactics':game.history().length<16?'opening':pieces<=12?'endgame':'general';const archived=Array.isArray(archive[category])?archive[category]:[];const lines=archived.length?archived:(Array.isArray(bot?.quips)?bot.quips:[]);if(!lines.length)return bot?.flavor||'';const index=game.isCheckmate()?2:game.isCheck()?1:move?.captured?0:game.history().length%lines.length;const selected=lines[index%lines.length];return typeof selected==='string'?selected:(selected?.text||bot?.flavor||'');}


function gameFromPgn(pgn){ const c=new Chess(); const ok=c.loadPgn(pgn,{sloppy:true}); if(!ok && !c.history().length) throw new Error('PGN לא נטען'); return c; }
function makeBoardState(pgn){ const c=new Chess(); c.loadPgn(pgn,{sloppy:true}); const hist=c.history({verbose:true}); return {hist,c}; }
function positionAfterPly(history,index){ return replayPositionAfterPly(Chess,history,index); }


function ProductBrand({section='Veyra Chess'}){
  return h('div',{className:'brand product-brand'},
    h('span',{className:'product-brand-name'},'OREN AND CLAUDE'),
    h('span',{className:'product-brand-divider','aria-hidden':true},'·'),
    h('span',{className:'product-brand-section'},section)
  );
}

const createHomeBoard: HomeBoardFactory = (element, position) => new Chessboard(element, {
  position, orientation: COLOR.white, responsive: true, assetsUrl: '/vendor/cm-chessboard/',
  style: { borderType: BORDER_TYPE.none, cssClass: 'default', pieces: { file: 'pieces/standard.svg' }, animationDuration: 0 },
});

function BotGame({bot,botIndex,sideChoice,minutes,start,level,plusAnalysis=null,onCoursePosition=null,coachDefault=false,microMission=null,onMicroMissionComplete,onReview,onBack,onGameFinished,backLabel,returnOverride=null}){
  bot=botAtLevel(bot,level);
  const [game,setGame]=useState(()=>startingGame(start,Chess));
  const [playerSide]=useState(()=>sideChoice==='random'?(Math.random()<0.5?'white':'black'):sideChoice);
  const [selected,setSelected]=useState(null);
  const [result,setResult]=useState(null);
  const [thinking,setThinking]=useState(false);
  const [lang,setUiLang]=useState(getLang());
  const [dialogueMuted,setDialogueMuted]=useState(()=>readDialogueMuted());
  const dialogueMutedRef=useRef(dialogueMuted);
  useEffect(()=>{dialogueMutedRef.current=dialogueMuted;},[dialogueMuted]);
  useEffect(()=>{const onLang=()=>setUiLang(getLang());window.addEventListener('tabia-language-change',onLang);return ()=>window.removeEventListener('tabia-language-change',onLang);},[]);
  const dialogueTrackerRef=useRef(createDialogueTracker());
  const [bubble,setBubble]=useState(()=>{const init=selectDialogueBubble(bot,{type:'game_start',actor:'bot',priority:100,ply:0},dialogueTrackerRef.current,readDialogueMuted());dialogueTrackerRef.current=init.tracker;return init.bubble;});
  const [whiteMs,setWhiteMs]=useState(minutes*60000);
  const [blackMs,setBlackMs]=useState(minutes*60000);
  const boardRef=useRef(null); const botOverlayRef=useRef(null); const boardObj=useRef(null); const timer=useRef(null); const botTimer=useRef(null);
  const [lifelines,setLifelines]=useState(()=>createCoachLifelineState(Boolean(coachDefault),3));
  const [lifelineWarning,setLifelineWarning]=useState(null);
  const [lifelineArrows,setLifelineArrows]=useState([]);
  const lifelinesRef=useRef(lifelines); lifelinesRef.current=lifelines;
  const bypassBlunderRef=useRef(false);
  const [missionCleanMoves,setMissionCleanMoves]=useState(0);
  const [missionDone,setMissionDone]=useState(false);
  const missionDoneRef=useRef(false);
  const gameRef=useRef(game); const resultRef=useRef(result); const thinkingRef=useRef(thinking);
  // Positions are rebuilt from FEN on each move, so the SAN history is kept here for opening-trap detection.
  const [trapNotice,setTrapNotice]=useState(null); const sanRef=useRef([]); const trapShownRef=useRef(false);
  const noteTrapMove=(san)=>{sanRef.current.push(san); if(trapShownRef.current)return; const n=botTrapNotice(sanRef.current,playerSide==='white'?'w':'b'); if(n){trapShownRef.current=true;setTrapNotice(n);}};
  const applyDialogueMove=(nextGame,mv,actor)=>{if(dialogueMutedRef.current)return; const ply=nextGame.history().length; const ev=detectMoveEvent(nextGame,mv,actor,ply); const res=selectDialogueBubble(bot,ev,dialogueTrackerRef.current,false); dialogueTrackerRef.current=res.tracker; if(res.bubble) setBubble(res.bubble);};
  const toggleDialogueMute=()=>{const next=!dialogueMuted; setDialogueMuted(next); writeDialogueMuted(next); if(next) setBubble(null);};
  useEffect(()=>{gameRef.current=game;onCoursePosition?.(game);},[game]);
  resultRef.current=result;
  useEffect(()=>{thinkingRef.current=thinking;},[thinking]);
  const botColor=playerSide==='white'?'b':'w';

  useEffect(()=>{
    const b=new Chessboard(boardRef.current,{position:game.fen(),orientation:playerSide==='white'?COLOR.white:COLOR.black,responsive:true,assetsUrl:'/vendor/cm-chessboard/',style:{borderType:BORDER_TYPE.none,cssClass:'default',showCoordinates:true,pieces:{file:'pieces/standard.svg'},animationDuration:260}});
    boardObj.current=b;
    const input=(ev)=>{
      const currentGame=gameRef.current;
      if(resultRef.current||thinkingRef.current)return false;
      if(ev.type==='moveInputStarted'){ ev.legalMoves=legalMoveHints(Chess,currentGame.fen(),ev.squareFrom); return currentGame.turn()===(playerSide==='white'?'w':'b'); }
      if(ev.type==='validateMoveInput'){
        return handleBotValidateMove(currentGame,ev.squareFrom,ev.squareTo,ev.promotion);
      }
      return true;
    };
    b.enableMoveInput(input,playerSide==='white'?COLOR.white:COLOR.black);
    return ()=>{clearInterval(timer.current); clearTimeout(botTimer.current); try{b.destroy()}catch{}};
  },[]);

  useEffect(()=>{ if(boardObj.current) boardObj.current.setPosition(game.fen(),true); if(result)return; const status=game.isCheckmate()? (game.turn()==='w'?'שחור ניצח במט':'לבן ניצח במט') : (game.isDraw()||game.isStalemate()||game.isThreefoldRepetition()||game.isInsufficientMaterial()) ? 'תיקו' : null; if(status){setResult(status);clearTimeout(botTimer.current);return;} if(game.turn()===botColor){setThinking(true); clearTimeout(botTimer.current); const budget=botBudgetMs(botColor==='w'?whiteMs:blackMs); const deadlineAt=botNow()+budget; const delay=botThinkingDelayMs(bot.elo,budget); const fen=game.fen(); let live=true; botTimer.current=setTimeout(()=>{(bot?.isOrenPlus && plusAnalysis?chooseOrenPlusMove(fen,bot,Chess,plusAnalysis).then(move=>({move})):bot?.isAdaptivePersonalBot?Promise.resolve({move:chooseAdaptiveBotMove(fen,bot,Chess)}):chooseBotMove(fen,bot,{deadlineAt,ChessCtor:Chess,enhancedStrength:true})).then(reply=>{if(!live||resultRef.current||gameRef.current.fen()!==fen)return; const c=copyGameWithHistory(Chess,gameRef.current); const play=m=>{try{return m?c.move({from:m.from,to:m.to,promotion:m.promotion||undefined}):null;}catch{return null;}}; const applied=play(reply.move)||play(botMoveOnPage(fen,bot,Chess)); setThinking(false); if(!applied)return; noteTrapMove(applied.san); applyDialogueMove(c,applied,'bot'); setGame(c);},()=>{});},delay); return ()=>{live=false; clearTimeout(botTimer.current); cancelBotMove(); setThinking(false);}; } else setThinking(false); },[game,result]);

  useEffect(()=>{ if(result){clearInterval(timer.current);return;} clearInterval(timer.current); timer.current=setInterval(()=>{if(game.turn()==='w')setWhiteMs(v=>{const n=v-100;if(n<=0){setResult('שחור ניצח על הזמן');return 0;}return n;}); else setBlackMs(v=>{const n=v-100;if(n<=0){setResult('לבן ניצח על הזמן');return 0;}return n;});},100); return ()=>clearInterval(timer.current); },[game,result]);

  const playerWon=(playerSide==='white'&&/^לבן ניצח/.test(result||''))||(playerSide==='black'&&/^שחור ניצח/.test(result||''));
  // The game counts the moment it ends: unlock + save happen here, not only if the player opens the review.
  const [finishInfo,setFinishInfo]=useState({}); const finishedRef=useRef(false);
  useEffect(()=>{ if(!result||finishedRef.current)return; finishedRef.current=true; const g=gameRef.current; const endEv=detectGameEndEvent(result,playerWon,g.history().length); const endRes=selectDialogueBubble(bot,endEv,dialogueTrackerRef.current,dialogueMutedRef.current); dialogueTrackerRef.current=endRes.tracker; if(endRes.bubble)setBubble(endRes.bubble); const score=/^לבן ניצח/.test(result)?'1-0':/^שחור ניצח/.test(result)?'0-1':'1/2-1/2'; const me='אני'; g.header('White',playerSide==='white'?me:bot.name,'Black',playerSide==='black'?me:bot.name,'Result',score); const resigned=/בהתפטרות/.test(result); if(microMission&&!missionDoneRef.current&&isMicroMissionCompleted(microMission,{won:playerWon,cleanMoves:missionCleanMoves,resigned})){missionDoneRef.current=true;setMissionDone(true);onMicroMissionComplete?.(microMission.stepId);} setFinishInfo(onGameFinished?.({won:playerWon,result,botIndex,pgn:g.pgn(),moves:g.history().length,meta:{white:playerSide==='white'?me:bot.name,black:playerSide==='black'?me:bot.name,result:score,source:'bot'}})||{}); telemetry('bot_game_finished',{botIndex,won:playerWon,result}); },[result]);
  function finishText(){onReview(game.pgn());}
  function resign(){if(!window.confirm('בטוח שאתה רוצה לפרוש? המשחק ייגמר בהפסד.'))return; setResult(playerSide==='white'?'שחור ניצח בהתפטרות':'לבן ניצח בהתפטרות');}
  function offerDraw(){setResult('תיקו');}
  useEffect(()=>{const redraw=()=>{if(!botOverlayRef.current||!boardRef.current)return;try{drawBoardArrowsAligned(botOverlayRef.current,boardRef.current,lifelineArrows,playerSide==='white'?'white':'black');}catch{}};redraw();const raf=requestAnimationFrame(redraw);window.addEventListener('resize',redraw);return ()=>{cancelAnimationFrame(raf);window.removeEventListener('resize',redraw);};},[lifelineArrows,playerSide,game]);
  function requestLifeline(){if(result||thinking||game.turn()!==(playerSide==='white'?'w':'b'))return;const res=consumeCoachLifeline(lifelines,game.fen(),Chess);if(!res.allowed||!res.hint)return;setLifelines(res.nextState);setLifelineWarning(null);setLifelineArrows([{from:res.hint.from,to:res.hint.to,who:'me'}]);}
  const applyPlayerMove=(baseGame,from,to,promotion)=>{const c=copyGameWithHistory(Chess,baseGame);const mv=c.move({from,to,promotion:promotion||undefined});if(!mv)return false;setLifelineWarning(null);setLifelineArrows([]);noteTrapMove(mv.san);applyDialogueMove(c,mv,'player');setGame(c);if(microMission&&!missionDoneRef.current){setMissionCleanMoves(prev=>{const next=prev+1;if(isMicroMissionCompleted(microMission,{won:Boolean(c.isCheckmate?.()),cleanMoves:next})){missionDoneRef.current=true;setMissionDone(true);onMicroMissionComplete?.(microMission.stepId);}return next;});}return true;};
  function handleBotValidateMove(currentGame,from,to,promotion){try{const guard=evaluateBotMoveGuard(lifelinesRef.current,bypassBlunderRef.current,currentGame.fen(),from,to,promotion,Chess);if(!guard.allowMove){setLifelineWarning(guard.warning);setLifelineArrows(guard.arrows);return false;}bypassBlunderRef.current=false;return applyPlayerMove(currentGame,from,to,promotion);}catch{return false;}}
  function forcePlayWarnedMove(){if(!lifelineWarning)return;bypassBlunderRef.current=true;applyPlayerMove(gameRef.current,lifelineWarning.from,lifelineWarning.to,lifelineWarning.promotion);bypassBlunderRef.current=false;}
  const activeBubbleText=dialogueMuted?(lang==='en'?'Bot dialogue muted':'בועות הדיבור מושתקות'):bubbleText(bubble,bot,lang);
  return h('div',{className:'app-shell'},
    h('header',{className:'topbar'},h(ProductBrand,{section:`משחק מול ${bot.name}`}),h('div',{className:'top-actions'},h(GlobalLanguageButton),h('button',{onClick:returnOverride?returnOverride.go:onBack},returnOverride?returnOverride.label:(backLabel||'חזרה לבוטים')))),
    h('main',{className:'main botgame-page','data-bot-cap':bot.searchDepthCap||'','data-playing-bot':bot.id||bot.slug,'data-playing-fen':game.fen()},
      h('div',{className:'botgame-top'},
        h('div',{className:'botgame-identity'},
          h('div',{className:'botgame-name-block'},h('b',{className:'botgame-name',dir:'auto'},bot.isOrenPlus || bot.id?.startsWith('oren-private-') ? bot.name : `${bot.name} • ${bot.elo} Elo`),bot.flavor&&h('span',{className:'muted botgame-flavor',dir:'auto'},bot.flavor),h('small',{className:'bot-origin'},`הדמיית שחמט · ${bot.era||''} · ${bot.region||''}`)),
          h('div',{className:'bot-speech-row'},
            h('div',{className:'bot-speech-bubble'+(dialogueMuted?' muted-bubble':''),'data-event':bubble?.eventType||'',role:'status','aria-live':'polite'},
              h('span',{className:'bot-speech-icon','aria-hidden':true},bot.piece||'♟'),
              h('p',{className:'bot-quip'},activeBubbleText)
            ),
            h('button',{type:'button',className:'bot-mute-btn','aria-pressed':dialogueMuted,title:lang==='en'?(dialogueMuted?'Unmute bot dialogue':'Mute bot dialogue'):(dialogueMuted?'הפעל הערות בוט':'השתק הערות בוט'),onClick:toggleDialogueMute},dialogueMuted?'🔇':'🔊')
          )
        ),
        h('span',{className:'muted botgame-turn'},result?'המשחק נגמר':thinking?'הבוט חושב...':'תורך')
      ),
      microMission&&h('div',{className:'evo-mission-banner'+(missionDone?' is-done':''),'data-evo-micro-mission':microMission.stepId,role:'status'},missionDone?`✅ משימת האימון היומי הושלמה: ${microMission.titleHe}!`:`🎯 ${microMission.titleHe} — ${microMission.goalHe}${microMission.requiresWin?'':` (${missionCleanMoves}/${microMission.targetCleanMoves} מהלכים נקיים)`}`),
            trapNotice&&h(OpeningTrapBanner,{notice:trapNotice,onClose:()=>setTrapNotice(null)}),
            h('div',{className:'botgame-layout'},
        h('div',{className:'board-wrap bot-board-wrap'},h('div',{ref:boardRef,className:'board'}),h('svg',{ref:botOverlayRef,className:'arrow-layer'})),
        h('aside',{className:'coach-card bot-side-panel'},h('div',{className:'clocks'},h('div',{className:'clock-box '+(game.turn()==='w'?'active':'')},formatClock(whiteMs)),h('div',{className:'clock-box '+(game.turn()==='b'?'active':'')},formatClock(blackMs))),!result&&h('div',{className:'bot-side-actions'},h('button',{onClick:resign},'פרוש'),h('button',{onClick:offerDraw},'הצע תיקו')),!result&&h('div',{className:'evo-lifeline-box','data-evo-lifelines':'true'},h('label',{className:'evo-lifeline-toggle'},h('input',{type:'checkbox',checked:lifelines.enabled,onChange:e=>{setLifelines(s=>({...s,enabled:e.target.checked}));if(!e.target.checked){setLifelineWarning(null);setLifelineArrows([]);}}}),h('span',null,`🛟 מצב מאמן · ${lifelines.remaining}/${lifelines.maxLifelines} קווי הצלה`)),lifelines.enabled&&h('button',{className:'evo-action-btn',disabled:lifelines.remaining<=0||thinking||game.turn()!==(playerSide==='white'?'w':'b'),'data-use-lifeline':'true',onClick:requestLifeline},lifelines.remaining>0?`הפעל קו הצלה (${lifelines.remaining} נותרו) 💡`:'נוצלו כל 3 קווי ההצלה'),lifelines.lastHint&&h('p',{className:'evo-lifeline-hint',role:'status'},lifelines.lastHint.explanationHe),lifelineWarning&&h('div',{className:'evo-lifeline-warn',role:'alert'},h('p',null,lifelineWarning.text),h('div',{className:'evo-lifeline-warn-actions'},h('button',{className:'primary',onClick:requestLifeline},'השתמש בקו הצלה 💡'),h('button',{onClick:forcePlayWarnedMove},'שחק בכל זאת')))),result&&h('div',{className:'result-card game-over-card',role:'status'},h('span',{className:'eyebrow'},'המשחק נגמר'),h('h2',null,result),h('p',null,playerWon?'ניצחת! 🎉':result==='תיקו'?'תיקו. משחק צמוד.':'הפעם הבוט ניצח. אפשר לנסות שוב.'),finishInfo.next&&h('p',{className:'game-over-unlock'},`🔓 נפתח הבוט הבא: ${finishInfo.next}`),finishInfo.saved&&h('small',{className:'muted'},'המשחק נשמר במשחקים השמורים שלך.'),(!start||start.reviewable)&&h('button',{className:'primary',onClick:finishText},'העבר לסקירה'),h('button',{onClick:returnOverride?returnOverride.go:onBack},returnOverride?returnOverride.label:(backLabel||'בוט אחר'))))
      )
    )
  );
}

function formatClock(ms){const s=Math.max(0,Math.ceil(ms/1000)); return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;}






function GlobalLanguageButton(){
  const [lang,setCurrentLang]=useState(getLang());
  useEffect(()=>{
    const onChange=()=>setCurrentLang(getLang());
    window.addEventListener('tabia-language-change',onChange);
    const cleanup=installDomTranslator();
    return ()=>{window.removeEventListener('tabia-language-change',onChange);cleanup?.();};
  },[]);
  return h('button',{className:'language-toggle',title:lang==='he'?'Switch to English':'החלפה לעברית',onClick:()=>{toggleLang();setCurrentLang(getLang());}},lang==='he'?'EN':'עברית');
}

function GlobalAccountButton({user,onOpen}){
  return user ? h('button',{className:'account-toggle',onClick:onOpen},getLang()==='he'?'👤 חשבון':'👤 Account') : null;
}

function AuthPage({mode,onModeChange,onAuthed,onVerify,onForgot}){
  const en=getLang()==='en';
  const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [username,setUsername]=useState(''); const [fullName,setFullName]=useState(''); const [birthDate,setBirthDate]=useState(''); const [country,setCountry]=useState('Israel'); const [acceptTerms,setAcceptTerms]=useState(false); const [busy,setBusy]=useState(false); const [msg,setMsg]=useState('');
  const [accessStage,setAccessStage]=useState('request'); const [accessCode,setAccessCode]=useState(''); const [accessToken,setAccessToken]=useState(''); const [expiresAt,setExpiresAt]=useState(0); const [secondsLeft,setSecondsLeft]=useState(0);
  const [googleOn,setGoogleOn]=useState(false); const [googleMode,setGoogleMode]=useState(false);
  useEffect(()=>{
    getJson('/api/auth?action=status').then(r=>setGoogleOn(r.data?.googleSignIn===true));
    const back=googleReturn(); if(!back) return;
    const p=new URLSearchParams(location.search);
    if(back==='google_complete'){setGoogleMode(true);setEmail(p.get('email')||'');setMsg(en?'Google confirmed your email. To create your Veyra account, get the operator’s approval code and finish the form (18+).':'Google אישר את האימייל שלך. כדי ליצור חשבון Veyra צריך קוד אישור מהמפעיל ולהשלים את הטופס (גיל 18 ומעלה).');}
    else setMsg(({google_email_exists:en?'This email already has a Veyra account with a password. Sign in with your password. Google was not linked to it.':'לאימייל הזה כבר יש חשבון Veyra עם סיסמה. היכנס עם הסיסמה. Google לא חובר לחשבון.',google_cancelled:en?'Google sign-in was cancelled.':'הכניסה עם Google בוטלה.',google_expired:en?'The Google sign-in took too long. Try again.':'הכניסה עם Google לקחה יותר מדי זמן. נסה שוב.'})[back]||(en?'Google sign-in did not work. Try again or use your password.':'הכניסה עם Google לא הצליחה. נסה שוב או היכנס עם סיסמה.'));
    history.replaceState(null,'',location.pathname);
  },[]);
  useEffect(()=>{
    if(mode!=='signup'){setAccessStage('request');setAccessCode('');setAccessToken('');setExpiresAt(0);setSecondsLeft(0);setMsg('');}
  },[mode]);
  useEffect(()=>{
    if((accessStage!=='code'&&accessStage!=='verified')||!expiresAt) return;
    const tick=()=>{
      const left=Math.max(0,Math.ceil((expiresAt-Date.now())/1000)); setSecondsLeft(left);
      if(left<=0){setAccessStage('request');setAccessCode('');setAccessToken('');setExpiresAt(0);setMsg(en?'The 12-minute code expired. Request a new code.':'קוד הגישה של 12 הדקות פג. צריך לבקש קוד חדש.');}
    };
    tick(); const timer=setInterval(tick,1000); return()=>clearInterval(timer);
  },[accessStage,expiresAt,en]);

  const requestCode=async()=>{
    if(!validEmailClient(email)){setMsg(en?'Enter a valid email first.':'הכנס קודם אימייל תקין.');return;}
    setBusy(true);setMsg('');
    const r=await postJson('/api/auth',{action:'request-access-code',email,language:getLang()});
    setBusy(false);
    if(r.ok&&r.data?.ok&&r.data.pending){setAccessStage('request');setExpiresAt(0);setAccessCode('');setSecondsLeft(0);setMsg(en?'Your signup request is waiting for operator approval. After approval, the operator will give you a six-digit code.':'בקשת ההרשמה שלך ממתינה לאישור המפעיל. אחרי האישור המפעיל ימסור לך קוד בן 6 ספרות.');return;}
    const map={ACCESS_RATE_LIMIT:en?'Too many access requests. Try again later.':'נשלחו יותר מדי בקשות גישה. נסה שוב מאוחר יותר.',ACCESS_EMAIL_FAILED:en?'The operator email could not be sent.':'לא הצלחנו לשלוח את בקשת הגישה למייל של המפעיל.',AUTH_NOT_CONFIGURED:en?'Account system is not connected yet. Follow the setup guide.':'מערכת החשבונות עדיין לא מחוברת. פעל לפי מדריך ההתקנה.'};
    setMsg(map[r.data?.error]||r.data?.error||(en?'Could not request access.':'לא הצלחתי לבקש גישה.'));
  };
  const verifyCode=async()=>{
    setBusy(true); setMsg('');
    const r=await postJson('/api/auth',{action:'verify-access-code',email,code:accessCode}); setBusy(false);
    if(r.ok&&r.data?.inviteToken){setAccessToken(r.data.inviteToken);setExpiresAt(Date.parse(r.data.expiresAt));setSecondsLeft(Math.max(0,Math.ceil((Date.parse(r.data.expiresAt)-Date.now())/1000)));setAccessStage('verified');setMsg(en?'Access approved. Finish creating your account.':'הגישה אושרה. עכשיו אפשר להשלים את יצירת החשבון.');return;}
    const map={ACCESS_CODE_EXPIRED:en?'The code expired after 12 minutes. Request a new code.':'הקוד פג אחרי 12 דקות. צריך לבקש קוד חדש.',ACCESS_CODE_LOCKED:en?'This code is locked after too many wrong attempts. Request a new code.':'הקוד ננעל אחרי יותר מדי ניסיונות שגויים. צריך לבקש קוד חדש.',ACCESS_CODE_INVALID:en?'The code is not correct.':'הקוד אינו נכון.'};
    setMsg(map[r.data?.error]||r.data?.error||(en?'Could not verify the code.':'לא הצלחתי לאמת את הקוד.'));
  };
  const submit=async()=>{
    setBusy(true);setMsg('');
    const action=mode==='signup'?'signup':'login';
    if(mode==='signup'&&!accessToken){setBusy(false);setMsg(en?'You must receive and enter an approved access code first.':'צריך לקבל ולהכניס קודם קוד גישה מאושר.');return;}
    // Google sign-up has no password (googleMode, integration side); the length check is for the password form only
    const missing=mode==='signup'?signupProblem({email,password:googleMode?'-'.repeat(10):password,username,fullName,birthDate,country,acceptTerms},en):loginProblem({email,password},en);
    if(missing){setBusy(false);setMsg(missing);return;}
    const body=mode==='signup'?{action,email,password:googleMode?'':password,username,fullName,birthDate,country,acceptTerms,language:getLang(),accessToken,google:googleMode||undefined}:{action,email,password};
    const r=await postJson('/api/auth',body);
    setBusy(false);
    if(r.ok&&r.data?.emailVerificationRequired){onVerify?.(email);return;}
    if(r.ok&&r.data?.user){onAuthed(r.data.user);return;}
    const map={VALIDATION_ERROR:mode==='signup'?(en?'Some details are missing or invalid. Check every field; the password needs at least 10 characters.':'חלק מהפרטים חסרים או לא תקינים. בדוק את כל השדות; הסיסמה צריכה לפחות 10 תווים.'):(en?'Enter a valid email and your password.':'הכנס אימייל תקין ואת הסיסמה.'),AGE_RESTRICTED:en?'You must be 18 or older to use Veyra Chess.':'כדי להשתמש ב־Veyra Chess צריך להיות בן/בת 18 ומעלה.',TERMS_REQUIRED:en?'You must accept the Terms of Use and Privacy Policy.':'צריך לאשר את תנאי השימוש ומדיניות הפרטיות.',USERNAME_TAKEN:en?'That username is already taken.':'שם המשתמש כבר תפוס.',EMAIL_NOT_VERIFIED:en?'Your email is not verified yet. Check your inbox first.':'האימייל עדיין לא מאומת. בדוק את תיבת הדואר קודם.',ACCESS_CODE_EXPIRED:en?'Your approval window expired. Request a new code.':'חלון האישור שלך פג. בקש קוד חדש.',ACCESS_CHECK_FAILED:en?'The access approval could not be checked.':'לא הצלחנו לבדוק את אישור הגישה.',AUTH_NOT_CONFIGURED:en?'Account system is not connected yet. Follow the setup guide.':'מערכת החשבונות עדיין לא מחוברת. פעל לפי מדריך ההתקנה.'};
    setMsg(map[r.data?.error]||r.data?.error|| (en?'Something went wrong.':'משהו השתבש.'));
  };
  const clock=()=>`${Math.floor(secondsLeft/60).toString().padStart(2,'0')}:${(secondsLeft%60).toString().padStart(2,'0')}`;
  return h('div',{className:'app-shell auth-shell'},h('div',{className:'auth-top-controls'},h(GlobalLanguageButton)),h('main',{className:'content auth-page'},
    h('section',{className:'auth-card'},h('div',{className:'auth-card-head'},h('button',{onClick:()=>onModeChange(mode==='signup'?'login':'signup')},mode==='signup'?(en?'I already have an account':'יש לי כבר חשבון'):(en?'Create an account':'יצירת חשבון')),h('span',{className:'auth-mode'},mode==='signup'?(en?'Create account':'יצירת חשבון'):(en?'Sign in':'כניסה'))),
    mode==='signup'&&accessStage!=='verified'&&h('div',{className:'access-approval-box'},
      h('div',{className:'eyebrow'},en?'PRIVATE ACCESS APPROVAL':'אישור גישה פרטי'),
      h('h2',null,en?'You need the operator’s code first':'צריך קודם קוד מהמפעיל'),
      h('p',{className:'small-muted'},en?'Before an account can be created, Veyra sends a request to the operator. The operator decides whether to give you the one-time six-digit code.':'לפני שאפשר לפתוח חשבון, Veyra שולח בקשת גישה למפעיל. המפעיל מחליט אם למסור לך את קוד הגישה החד־פעמי בן 6 הספרות.'),
      h('label',null,'Email',h('input',{type:'email',value:email,onChange:e=>setEmail(e.target.value),autoComplete:'email',disabled:accessStage==='code'})),
      accessStage==='request'&&h('div',{className:'access-request-actions'},h('button',{className:'primary',disabled:busy,onClick:requestCode},busy?(en?'Sending request...':'שולח בקשה...'):(en?'Request access approval':'בקש אישור גישה')),h('button',{disabled:busy,onClick:()=>{setAccessStage('code');setExpiresAt(0);setMsg('');}},en?'I already have an approved code':'יש לי כבר קוד שאושר')),
      accessStage==='code'&&h('div',{className:'access-code-step'},h('p',{className:'small-muted'},expiresAt?(en?'The code expires in 12 minutes.':'הקוד פג אחרי 12 דקות.'): (en?'Enter the six-digit code the operator gave you. The timer starts when the server approves and issues the code.':'הכנס את קוד 6 הספרות שהמפעיל נתן לך. הספירה מתחילה כשהשרת מאשר ומנפיק את הקוד.')),expiresAt&&h('div',{className:'access-countdown'},clock()),h('input',{className:'access-code-input',inputMode:'numeric',pattern:'[0-9]*',maxLength:6,value:accessCode,onChange:e=>setAccessCode(e.target.value.replace(/\D/g,'').slice(0,6)),placeholder:'123456',autoComplete:'one-time-code'}),h('button',{className:'primary',disabled:busy||accessCode.length!==6,onClick:verifyCode},busy?(en?'Checking...':'בודק...'):(en?'Enter approved code':'אמת קוד')),h('button',{disabled:busy,onClick:requestCode},en?'Request another code':'בקש קוד חדש')),
      msg&&h('div',{className:'auth-message error'},msg)
    ),
    mode==='signup'&&accessStage==='verified'&&h('div',{className:'access-approved-box'},h('div',{className:'eyebrow'},'ACCESS APPROVED'),h('p',null,en?'The operator approved this signup. Finish the account form before the 12-minute approval window expires.':'המפעיל אישר את ההרשמה. השלם את הטופס לפני שחלון האישור של 12 הדקות יפוג.'),h('div',{className:'access-countdown'},clock())),
    mode==='signup'&&accessStage==='verified'&&h('div',{className:'form-grid'},h('label',null,en?'Full name':'שם מלא',h('input',{value:fullName,onChange:e=>setFullName(e.target.value),autoComplete:'name'})),h('label',null,en?'Username':'שם משתמש',h('input',{value:username,onChange:e=>setUsername(e.target.value),autoComplete:'username'})),h('label',null,en?'Birth date':'תאריך לידה',h('input',{type:'date',value:birthDate,onChange:e=>setBirthDate(e.target.value)})),h('label',null,en?'Country':'מדינה',h('input',{value:country,onChange:e=>setCountry(e.target.value),autoComplete:'country-name'}))),
    mode==='login'&&h('label',null,'Email',h('input',{type:'email',value:email,onChange:e=>setEmail(e.target.value),autoComplete:'email'})),
    (mode==='signup'&&accessStage==='verified'&&!googleMode||mode==='login')&&h('label',null,en?'Password (10+ characters)':'סיסמה (10 תווים לפחות)',h('input',{type:'password',value:password,onChange:e=>setPassword(e.target.value),onKeyDown:e=>{if(e.key==='Enter'&&!busy){e.preventDefault();submit();}},autoComplete:mode==='signup'?'new-password':'current-password'})),
    mode==='signup'&&accessStage==='verified'&&h('label',{className:'consent-row'},h('input',{type:'checkbox',checked:acceptTerms,onChange:e=>setAcceptTerms(e.target.checked)}),h('span',null,en?'I explicitly accept the Terms of Use and Privacy Policy.':'אני מאשר/ת במפורש את תנאי השימוש ואת מדיניות הפרטיות.')),
    mode==='signup'&&accessStage==='verified'&&h('p',{className:'small-muted'},en?'By creating an account you agree to the current Terms and Privacy Policy. The operator is not a lawyer.':'בעת יצירת חשבון אתה מסכים לגרסאות הנוכחיות של תנאי השימוש ומדיניות הפרטיות. המפעיל אינו עורך דין.'),
    mode==='login'&&onForgot&&h('button',{className:'link-button',onClick:onForgot},en?'Forgot your password?':'שכחת את הסיסמה?'),
    mode==='login'&&h('p',{className:'small-muted'},en?'Existing accounts do not need a new approval code. Your email must already be verified.':'חשבונות קיימים לא צריכים קוד אישור חדש. האימייל שלהם חייב להיות מאומת.'),
    googleOn&&!googleMode&&(mode==='login'||accessStage==='request')&&h('button',{className:'google-signin',type:'button',onClick:()=>{location.href='/api/auth?action=google-start';}},en?'Continue with Google':'המשך עם Google'),
    msg&&accessStage!=='code'&&h('div',{className:'auth-message error'},msg),
    ((mode==='signup'&&accessStage==='verified')||mode==='login')&&h('button',{className:'primary',disabled:busy,onClick:submit},busy?(en?'Working...':'מעבד...'):(mode==='signup'?(en?'Create account':'צור חשבון'):(en?'Sign in':'היכנס')))
  )));
}

function signupProblem({email,password,username,fullName,birthDate,country,acceptTerms},en){
  if(!fullName.trim()||!username.trim()||!birthDate||!country.trim()) return en?'Fill in every field: full name, username, birth date and country.':'מלא את כל השדות: שם מלא, שם משתמש, תאריך לידה ומדינה.';
  if(!validEmailClient(email)) return en?'Enter a valid email.':'הכנס אימייל תקין.';
  if(password.length<10) return en?'The password needs at least 10 characters.':'הסיסמה צריכה לפחות 10 תווים.';
  if(!acceptTerms) return en?'You must accept the Terms of Use and Privacy Policy.':'צריך לאשר את תנאי השימוש ומדיניות הפרטיות.';
  return '';
}
function loginProblem({email,password},en){
  if(!validEmailClient(email)) return en?'Enter a valid email.':'הכנס אימייל תקין.';
  if(!password) return en?'Enter your password.':'הכנס את הסיסמה.';
  return '';
}
// what the account gives back at the next sign-in (/api/sync progress + appState); kept on this browser only while signed in
const USER_LOCAL_KEYS=['chesscom_username','lichess_username','veyra_archive_provider_v1','veyra_archive_reviews_v1','veyra_daily_review_v1',BOT_PROGRESS_KEY,'veyra_progress_v1',ADAPTIVE_OPT_IN_KEY];
function clearUserLocalData(){for(const key of USER_LOCAL_KEYS){try{localStorage.removeItem(key);}catch{}}}

function validEmailClient(email){return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email||''));}

function PasswordResetPage({token,onDone}){
  const en=getLang()==='en'; const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [busy,setBusy]=useState(false); const [msg,setMsg]=useState(''); const [done,setDone]=useState(false);
  const send=async()=>{
    if(!validEmailClient(email)){setMsg(en?'Enter a valid email.':'הכנס אימייל תקין.');return;}
    setBusy(true);setMsg('');const r=await postJson('/api/auth',{action:'forgot-password',email,language:getLang()});setBusy(false);
    if(r.ok){setDone(true);setMsg(en?'If an account uses this email, a reset link is on its way. Check your inbox.':'אם יש חשבון עם האימייל הזה, נשלח אליו קישור לאיפוס הסיסמה. בדוק את תיבת הדואר.');return;}
    const map={EMAIL_NOT_CONFIGURED:en?'Password reset by email is not connected on this site yet. Contact the operator.':'איפוס סיסמה במייל עדיין לא מחובר באתר הזה. פנה למפעיל.',RATE_LIMIT:en?'Too many requests. Try again in a few minutes.':'יותר מדי בקשות. נסה שוב בעוד כמה דקות.'};
    setMsg(map[r.data?.error]||(en?'Could not send the reset link.':'לא הצלחתי לשלוח קישור לאיפוס.'));
  };
  const save=async()=>{
    if(password.length<10){setMsg(en?'The password needs at least 10 characters.':'הסיסמה צריכה לפחות 10 תווים.');return;}
    setBusy(true);setMsg('');const r=await postJson('/api/auth',{action:'reset-password',token,password});setBusy(false);
    if(r.ok){setDone(true);setMsg(en?'Your password was changed. You can sign in now.':'הסיסמה עודכנה. אפשר להיכנס עכשיו.');return;}
    setMsg(r.data?.error==='RESET_LINK_INVALID'?(en?'This reset link is no longer valid. Ask for a new one.':'קישור האיפוס כבר לא בתוקף. בקש קישור חדש.'):(en?'Could not change the password.':'לא הצלחתי לעדכן את הסיסמה.'));
  };
  const enter=(fn)=>(e)=>{if(e.key==='Enter'&&!busy){e.preventDefault();fn();}};
  return h('div',{className:'app-shell auth-shell'},h('div',{className:'auth-top-controls'},h(GlobalLanguageButton)),h('main',{className:'content auth-page'},
    h('section',{className:'auth-card','data-password-reset':token?'set':'request'},h('div',{className:'auth-card-head'},h('button',{onClick:onDone},en?'Back to sign in':'חזרה לכניסה'),h('span',{className:'auth-mode'},token?(en?'New password':'סיסמה חדשה'):(en?'Forgot password':'שכחתי סיסמה'))),
      !done&&!token&&h('label',null,'Email',h('input',{type:'email',value:email,onChange:e=>setEmail(e.target.value),onKeyDown:enter(send),autoComplete:'email'})),
      !done&&token&&h('label',null,en?'New password (10+ characters)':'סיסמה חדשה (10 תווים לפחות)',h('input',{type:'password',value:password,onChange:e=>setPassword(e.target.value),onKeyDown:enter(save),autoComplete:'new-password'})),
      msg&&h('div',{className:'auth-message'+(done?'':' error'),role:'status'},msg),
      done?h('button',{className:'primary',onClick:onDone},en?'Sign in':'לכניסה')
        :h('button',{className:'primary',disabled:busy,onClick:token?save:send},busy?(en?'Working...':'מעבד...'):token?(en?'Save new password':'שמור סיסמה חדשה'):(en?'Send reset link':'שלח קישור לאיפוס')))));
}

function VerifyPage({email,onBack}){
  const en=getLang()==='en'; const [busy,setBusy]=useState(false); const [msg,setMsg]=useState('');
  const resend=async()=>{setBusy(true);const r=await postJson('/api/auth',{action:'resend',email});setBusy(false);setMsg(r.ok?(en?'A new verification email was requested.':'נשלחה בקשת אימות חדשה.'):(en?'Could not resend the email.':'לא הצלחתי לשלוח שוב את האימייל.'));};
  return h('div',{className:'app-shell auth-shell'},h('div',{className:'auth-top-controls'},h(GlobalLanguageButton)),h('main',{className:'content auth-page'},h('section',{className:'auth-card center'},h('div',{className:'eyebrow'},'EMAIL VERIFICATION'),h('h1',null,en?'Check your email':'בדוק את האימייל שלך'),h('p',null,en?`We sent a verification email to ${email}. You cannot enter Veyra until the email is verified.`:`שלחנו אימייל אימות ל־${email}. אי אפשר להיכנס ל־Veyra לפני שהאימייל מאומת.`),h('p',{className:'small-muted'},en?'The free built-in email service is intended for the private beta and has rate limits.':'שירות האימייל החינמי המובנה מיועד לבטא הפרטית ויש לו מגבלות קצב.'),h('button',{className:'primary',disabled:busy,onClick:resend},busy?(en?'Sending...':'שולח...'):(en?'Resend verification email':'שלח אימייל אימות שוב')),msg&&h('div',{className:'auth-message'},msg),h('button',{onClick:onBack},en?'Back':'חזרה'))));
}

// ===== Openings trainer: per-line practice, completion badge, recommendation, account sync =====
const OPEN_PROG_KEY='veyra_progress_v1';
function readLocalProgress(){try{const p=JSON.parse(localStorage.getItem(OPEN_PROG_KEY)||'{}');return p&&typeof p==='object'?p:{};}catch{return {};}}
function writeLocalProgress(p){try{localStorage.setItem(OPEN_PROG_KEY,JSON.stringify(p));}catch{}}
function mergeProgress(a,b){
  const done={...(a?.done||{})}; for(const k of Object.keys(b?.done||{})) done[k]=Math.max(done[k]||0,b.done[k]||0);
  const completed={...(a?.completed||{})}; for(const k of Object.keys(b?.completed||{})) completed[k]=Math.max(completed[k]||0,b.completed[k]||0);
  return {done,completed,bot:Math.max(Number(a?.bot)||0,Number(b?.bot)||0)};
}
function OpeningBotPracticeCard({ op, line, userIsWhite, en, onStartPractice }){
  const expert = getExpertForOpening(op.id);
  const [practiceSide, setPracticeSide] = useState('my');
  const [practiceMinutes, setPracticeMinutes] = useState(5);
  const [practiceScope, setPracticeScope] = useState(line ? 'line' : 'all');

  const chosenPlayerSide = practiceSide === 'my'
    ? (userIsWhite ? 'white' : 'black')
    : (userIsWhite ? 'black' : 'white');

  return h('div', {
    className: 'panel open-bot-practice',
    style: {
      border: '1px solid var(--primary)',
      marginTop: '16px',
      background: 'var(--surface-tile-1, rgba(255,255,255,0.03))',
      borderRadius: '8px',
      padding: '16px'
    }
  },
    h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' } },
      h('div', null,
        h('span', { className: 'stage-pill', style: { background: 'var(--primary)', color: '#fff', marginBottom: '6px', display: 'inline-block' } },
          en ? 'PRACTICE VS HISTORICAL BOT' : 'תרגול מול בוט היסטורי'
        ),
        h('h3', { style: { margin: '6px 0 4px 0' } }, `⚔️ ${en ? expert.botName : expert.hebrewName} • ${expert.elo} Elo`),
        h('p', { className: 'muted', style: { margin: '0 0 6px 0' } }, en ? expert.title : `${expert.title} — ${expert.rationale}`)
      )
    ),
    h('div', { style: { marginTop: '14px', display: 'flex', flexDirection: 'column', gap: '12px' } },
      h('div', null,
        h('small', { className: 'muted', style: { display: 'block', marginBottom: '6px', fontWeight: 'bold' } },
          en ? 'Select Your Side:' : 'בחר את הצד שלך:'
        ),
        h('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
          h('button', {
            type: 'button',
            className: practiceSide === 'my' ? 'primary' : '',
            onClick: () => setPracticeSide('my')
          }, userIsWhite
            ? (en ? 'White ♔ (Your Learned Side)' : 'שחק לבן ♔ (הצד שלמדת)')
            : (en ? 'Black ♚ (Your Learned Side)' : 'שחק שחור ♚ (הצד שלמדת)')
          ),
          h('button', {
            type: 'button',
            className: practiceSide === 'opp' ? 'primary' : '',
            onClick: () => setPracticeSide('opp')
          }, userIsWhite
            ? (en ? 'Black ♚ (Learn to Defend / Play Against)' : 'שחק שחור ♚ (למד להתמודד נגד זה)')
            : (en ? 'White ♔ (Learn to Defend / Play Against)' : 'שחק לבן ♔ (למד להתמודד נגד זה)')
          )
        )
      ),
      h('div', null,
        h('small', { className: 'muted', style: { display: 'block', marginBottom: '6px', fontWeight: 'bold' } },
          en ? 'Time Control (Clock):' : 'בקרת זמן (שעון):'
        ),
        h('div', { className: 'row', style: { gap: '8px' } },
          [3, 5, 10].map(m => h('button', {
            key: m,
            type: 'button',
            className: practiceMinutes === m ? 'primary' : '',
            onClick: () => setPracticeMinutes(m)
          }, en ? `${m} min` : `${m} דקות`))
        )
      ),
      line && h('div', null,
        h('small', { className: 'muted', style: { display: 'block', marginBottom: '6px', fontWeight: 'bold' } },
          en ? 'Theory Book Scope:' : 'היקף תיאוריית הספר:'
        ),
        h('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
          h('button', {
            type: 'button',
            className: practiceScope === 'line' ? 'primary' : '',
            onClick: () => setPracticeScope('line')
          }, en ? `Line only: ${line.name}` : `הוואריאנט הנוכחי: ${line.name}`),
          h('button', {
            type: 'button',
            className: practiceScope === 'all' ? 'primary' : '',
            onClick: () => setPracticeScope('all')
          }, en ? `All ${op.name} lines` : `כל ואריאנטי ${op.name}`)
        )
      ),
      h('button', {
        type: 'button',
        className: 'primary',
        style: { marginTop: '6px', padding: '12px 20px', fontSize: '1.05rem', fontWeight: 'bold' },
        onClick: () => onStartPractice?.({
          botId: expert.botId,
          opening: op,
          line: practiceScope === 'line' ? line : null,
          playerSide: chosenPlayerSide,
          minutes: practiceMinutes
        })
      }, en ? `⚔️ Start Practice Game vs ${expert.botName}` : `⚔️ התחל משחק תרגול מול ${expert.hebrewName}`)
    )
  );
}

function OpeningsPage({user,onBack,onStartBotPractice,analyzePosition}){
  const [session,setSession]=useState(null);
  const en=getLang()==='en';
  const [data,setData]=useState([]); const [recs,setRecs]=useState({});
  const [prog,setProg]=useState(()=>mergeProgress(readLocalProgress(),{}));
  const [sync,setSync]=useState(user?'loading':'local');
  const [oi,setOi]=useState(-1); const [li,setLi]=useState(0); const [ply,setPly]=useState(0);
  const [quiz,setQuiz]=useState(false); const [learn,setLearn]=useState(false); const [msg,setMsg]=useState('');
  const [mist,setMist]=useState(0); const [cheated,setCheated]=useState(false); const [celebrate,setCelebrate]=useState(null);
  const [loop,setLoop]=useState(null); const [msgKind,setMsgKind]=useState(''); const [understoodGate,setUnderstoodGate]=useState(false); const [loopMark,setLoopMark]=useState(null); const loopFinished=useRef('');
  const boardRef=useRef(null); const boardObj=useRef(null); const saveTimer=useRef(null); const loaded=useRef(false);
  const boardInput=useRef(''); const boardHooks=useRef({state:()=>({active:false,fen:'',expected:''}),verdict:(_ok:boolean)=>{},reset:()=>{},white:true,en:false}); const kbDetach=useRef(null);
  const [loadError,setLoadError]=useState(false); const [loadTry,setLoadTry]=useState(0);
  const [openingStreak,setOpeningStreak]=useState({status:'idle',pending:0} as OpeningStreakUpdate);
  const openingStreakClient=useRef(null);
  useEffect(()=>{
    setOpeningStreak({status:'idle',pending:0});
    if(!user?.id)return;
    let client;
    try{
      client=createOpeningStreakClient({userId:user.id,storage:localStorage,fetch:window.fetch.bind(window),
        uuid:()=>crypto.randomUUID(),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC',onChange:setOpeningStreak});
    }catch(error){setOpeningStreak({status:'error',pending:0,error:String(error)});return;}
    openingStreakClient.current=client;
    const retry=()=>{void client.flush();};
    retry();window.addEventListener('online',retry);
    return()=>{client.dispose();openingStreakClient.current=null;window.removeEventListener('online',retry);};
  },[user?.id]);
  useEffect(()=>{setLoadError(false);(async()=>{try{const [a,b]=await Promise.all([fetch('/data/repertoire.json').then(r=>r.json()),fetch('/data/recommendations.json').then(r=>r.json()).catch(()=>({}))]);setData(a);setRecs(b);}catch{setLoadError(true);}})();},[loadTry]);
  useEffect(()=>{if(!user){loaded.current=true;return;}let off=false;(async()=>{const r=await getJson('/api/sync');if(off)return;if(r.ok&&r.data?.ok){const owner=localStorage.getItem(ACCOUNT_SYNC_OWNER_KEY);const local=(!owner||owner===user.id)?readLocalProgress():{};const m=mergeProgress(local,r.data.progress||{});setProg(m);writeLocalProgress(m);loaded.current=true;setSync('synced');fetch('/api/sync',{method:'PUT',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({progress:m})}).catch(()=>{});}else{loaded.current=true;setSync('error');}})();return()=>{off=true;};},[user?.id]);
  function persist(next){setProg(next);writeLocalProgress(next);if(!user)return;setSync('saving');clearTimeout(saveTimer.current);saveTimer.current=setTimeout(async()=>{try{const r=await fetch('/api/sync',{method:'PUT',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({progress:next})});setSync(r.ok?'synced':'error');}catch{setSync('error');}},600);}
  const op=data[oi]; const lines=op?op.lines:[]; const line=lines[li]; const moves=line?line.moves.map(m=>m[0]):[];
  const userIsWhite=op?op.color==='w':true;
  function fenAt(n){const c=new Chess();for(let i=0;i<n&&i<moves.length;i++){try{c.move(moves[i]);}catch{break;}}return c.fen();}
  // While the הבנתי gate is up the board keeps the final line position for visual memory;
  // it resets to the start only after the learner confirms and recall begins.
  const boardPly=understoodGate?moves.length:ply;
  const prevBoardPly=useRef(0);
  useEffect(()=>{
    if(session||!boardRef.current||!op)return;
    const orientation=userIsWhite?COLOR.white:COLOR.black; const fen=fenAt(boardPly);
    if(!boardObj.current){boardObj.current=new Chessboard(boardRef.current,{position:fen,orientation,responsive:true,assetsUrl:'/vendor/cm-chessboard/',style:{borderType:BORDER_TYPE.none,cssClass:'default',showCoordinates:true,pieces:{file:'pieces/standard.svg'},animationDuration:260},extensions:openingBoardExtensions()});}
    else{
      // Never re-set the same orientation: the vendor turn animation redraws an empty
      // board for a frame or two, which read as pieces vanishing after every move.
      if(boardObj.current.getOrientation()!==orientation)boardObj.current.setOrientation(orientation,false);
      // One clean slide forward; instant snap for stage resets / stepping backward.
      const forward=boardPly>prevBoardPly.current&&boardPly-prevBoardPly.current<=2;
      if(boardObj.current.getPosition()!==fen)boardObj.current.setPosition(fen,forward);
    }
    prevBoardPly.current=boardPly;
    const inputKey=op.id+(userIsWhite?'w':'b');
    if(boardInput.current!==inputKey){boardInput.current=inputKey;const hooks={getState:()=>boardHooks.current.state(),onVerdict:(ok)=>boardHooks.current.verdict(ok),resetBoard:()=>boardHooks.current.reset()};enableQuizBoardInput(boardObj.current,orientation,Chess,hooks);
      kbDetach.current&&kbDetach.current();kbDetach.current=attachQuizBoardKeyboard(boardRef.current.parentElement,boardRef.current,Chess,{...hooks,isWhite:()=>boardHooks.current.white,en:()=>boardHooks.current.en});}
  },[oi,li,boardPly,op&&op.id,session]);
  // Markers redraw on their own: a hint/mistake marker must never re-set the position.
  useEffect(()=>{if(boardObj.current)drawLoopMarkers(boardObj.current,loopMark);},[loopMark,oi,li]);
  useEffect(()=>{if((session||oi<0)&&boardObj.current){try{boardObj.current.destroy();}catch{}boardObj.current=null;boardInput.current='';kbDetach.current&&kbDetach.current();kbDetach.current=null;}},[oi,session]);
  // Opponent auto-plays inside the unit loop (learn / practice / reconstruct). Review positions are
  // isolated decisions, so there is no opponent ply there.
  useEffect(()=>{if(!quiz||!line||!loop||understoodGate)return;if(loop.stage==='review'||loop.stage==='complete')return;if(ply>=moves.length)return;const mineNow=(ply%2===0)===userIsWhite;if(mineNow)return;const t=setTimeout(()=>{const next=applyOpponentMove(loop,moves.length);setLoop(next);setPly(currentPly(next,moves.length));stageMessage(next);},350);return()=>clearTimeout(t);},[quiz,ply,li,oi,loop,understoodGate]);
  function isLearned(o,l){return !!prog.done?.[o.id+'/'+l.id];}
  function progressOf(o){const core=coreLines(o);const n=core.filter(l=>isLearned(o,l)).length;return {n,total:core.length,done:n===core.length};}
  function startLine(i){setLi(i);setPly(0);setQuiz(false);setLoop(null);setUnderstoodGate(false);setMsg('');setMsgKind('');setMist(0);setCheated(false);}
  function loopKey(){return 'veyra_opening_loop_v1:'+(user?.id||'guest')+':'+op.id+'/'+line.id;}
  function stageMessage(next){
    const names={learn:en?'Learn: play the shown move.':'למד: שחק את המסע המוצג.',practice:en?'Now practice without help — recall it.':'עכשיו תרגל בלי עזרה — זכור את המסע.',review:en?'Now review the hardest moves.':'עכשיו חוזרים על המסעים הקשים ביותר.',reconstruct:en?'Now reconstruct the whole line from the start.':'עכשיו שחזר את כל הקו מההתחלה.',complete:''};
    if(next.lastEvent==='practice'){setUnderstoodGate(true);setMsg(en?'You saw the whole line. Ready to recall it?':'ראית את כל הקו. מוכן לזכור אותו בלי עזרה?');setMsgKind('stage');return;}
    if(next.lastEvent==='review'&&next.reconstructPass>1){setMsg(en?'That reconstruction was not clean yet — first fix the moves you missed, then reconstruct the whole line again.':'השחזור עוד לא היה נקי — קודם מתקנים את המסעים שטעית בהם, ואז משחזרים שוב את כל הקו.');setMsgKind('stage');return;}
    if(next.lastEvent==='reconstruct'&&next.reconstructPass>1){setMsg(en?'Now reconstruct the whole line again from the start to close the unit.':'עכשיו שחזר שוב את כל הקו מההתחלה כדי לסגור את היחידה.');setMsgKind('stage');return;}
    if(next.lastEvent==='review'||next.lastEvent==='reconstruct'){setMsg(names[next.stage]);setMsgKind('stage');}
  }
  function startQuiz(){
    setLearn(false);setMist(0);setCheated(false);setMsgKind('');setUnderstoodGate(false);loopFinished.current='';
    let restored=null;
    try{const saved=JSON.parse(localStorage.getItem(loopKey())||'null');
      if(saved&&saved.total===moves.length&&saved.state&&saved.state.stage!=='complete'&&Array.isArray(saved.state.queue))restored=saved.state;}catch{}
    const fresh=restored||createLoop(moves.length,userIsWhite);
    setLoop(fresh);setPly(currentPly(fresh,moves.length));setQuiz(true);
    setMsg(restored?(en?'Resuming your unit where you left it.':'ממשיכים את היחידה מהמקום שעצרת.'):(en?'Learn: play the shown move.':'למד: שחק את המסע המוצג.'));
    setMsgKind('stage');
  }
  function markLearned(){
    const done={...(prog.done||{}),[op.id+'/'+line.id]:Date.now()}; const next={...prog,done};
    const was=progressOf(op).done; const core=coreLines(op); const now=core.every(l=>done[op.id+'/'+l.id]);
    if(now&&!was){
      next.completed={...(prog.completed||{}),[op.id]:Date.now()};persist(next);setCelebrate(op.id);
      void openingStreakClient.current?.record(op.id,core.map(l=>({lineId:l.id,moves:l.moves.map(m=>m[0])})));
    }else persist(next);
  }
  function finishQuiz(done){
    const key=op.id+'/'+line.id+':'+done.wrongAttempts+':'+done.hintCost;
    if(loopFinished.current===key)return; loopFinished.current=key;
    try{localStorage.removeItem(loopKey());}catch{}
    if(earnsLearnedMark(done)){markLearned();setMsg(en?'Unit complete — line learned ✓':'היחידה הושלמה — הקו נלמד ✓');}
    else setMsg(en?'Unit complete. One cleaner reconstruction will mark it learned.':'היחידה הושלמה. שחזור נקי אחד נוסף יסמן את הקו כנלמד.');
    setMsgKind('complete');
  }
  useEffect(()=>{if(quiz&&line&&loop&&loop.stage==='complete')finishQuiz(loop);},[quiz,loop]);
  // No scrollIntoView: the unit fits the viewport (svh board sizing), scrolling only cut the board top.
  useEffect(()=>{
    if(!quiz||!loop||loop.stage!=='learn'||ply>=moves.length||(ply%2===0)!==userIsWhite)return;
    try{const legal=new Chess(fenAt(ply)).moves({verbose:true});
      const exp=legal.find(m=>m.san.replace(/[+#!?]+$/,'')===String(moves[ply]).replace(/[+#!?]+$/,''));
      if(exp)setLoopMark({from:exp.from,to:exp.to});}catch{}
  },[quiz,loop,ply]);
  useEffect(()=>{if(quiz&&loop&&line&&loop.stage!=='complete'){try{localStorage.setItem(loopKey(),JSON.stringify({total:moves.length,state:loop}));}catch{}}},[loop,quiz]);
  function applyVerdict(ok,san){
    if(!loop){if(ok){setMsg('');setPly(ply+1);}else{setMist(mist+1);setMsg(en?'Not that move. Try again, or tap Hint.':'לא המהלך הזה. נסה שוב או לחץ על רמז.');}return;}
    const expected=moves[ply];
    const next=loopVerdict(loop,moves.length,ok);
    setLoop(next);setPly(currentPly(next,moves.length));setMist(next.wrongAttempts);setCheated(next.hintCost>0);
    if(!ok){
      // Coach rule: a mistake must not give the answer away. Red marker on the played square and one
      // short retry sentence only; the line move (text + green markers) reveals at hint 3 or after
      // two failed tries at this decision, so graded hints keep their value.
      let squares={};try{const legal=new Chess(fenAt(ply)).moves({verbose:true});
        const exp=legal.find(m=>m.san.replace(/[+#!?]+$/,'')===String(expected).replace(/[+#!?]+$/,''));
        const got=legal.find(m=>m.san===san);
        squares=shouldReveal(next)?{from:exp?.from,to:exp?.to,wrongTo:got?.to}:{wrongTo:got?.to};}catch{}
      setLoopMark(squares);
      if(shouldReveal(next)){
        const rawWhy=line.moves[ply]?.[1]||hintText(expected,1,en);
        const why=String(rawWhy).split(/\s+/).slice(0,16).join(' ');
        setMsg((en?'✗ Not ':'✗ לא ')+(san||'')+(en?' — play ':' — שחק ')+expected+'. '+why);
      }else{
        setMsg(en?'✗ Not that move — try again, or ask for a hint.':'✗ לא המסע הזה — נסה שוב, או בקש רמז.');
      }
      setMsgKind('wrong');return;
    }
    setLoopMark(null);
    if(next.stage!==loop.stage){stageMessage(next);return;}
    // Coach rule: silence on ordinary correct moves. The board advancing is the feedback.
    setMsg('');setMsgKind('');
  }
  boardHooks.current={state:()=>({active:quiz&&!!line&&ply<moves.length&&(ply%2===0)===userIsWhite&&!understoodGate,fen:fenAt(ply),expected:moves[ply]||''}),verdict:applyVerdict,reset:()=>boardObj.current&&boardObj.current.setPosition(fenAt(ply),true),white:userIsWhite,en};
  function hint(){
    if(!quiz||!loop||ply>=moves.length||loop.stage==='learn')return;
    const next=requestHint(loop,moves.length);setLoop(next);setCheated(true);
    let from='',to='';try{const legal=new Chess(fenAt(ply)).moves({verbose:true});const hit=legal.find(m=>m.san.replace(/[+#!?]+$/,'')===String(moves[ply]).replace(/[+#!?]+$/,''));from=hit?.from||'';to=hit?.to||'';}catch{}
    const idea=next.hintLevel===1&&line.moves[ply]?.[1]?line.moves[ply][1]:hintText(moves[ply],next.hintLevel,en,from,to);
    if(next.hintLevel>=3&&from&&to)setLoopMark({from,to});
    setMsg((en?'Hint ':'רמז ')+next.hintLevel+'/3: '+String(idea).split(/\s+/).slice(0,16).join(' '));setMsgKind('hint');
  }
  const sicilian=data.find(o=>o.id==='sicilian');
  const najdorf=sicilian?.lines.find(l=>l.id==='najdorf-variation');
  if(session)return h(OpeningSession,{key:user?.id||'guest',op:session.op,line:session.line,Chess,owner:user?.id||'guest',
    analyze:analyzePosition,exit:()=>setSession(null)});
  const totalDone=data.filter(o=>progressOf(o).done).length;
  const rec=op?(recs[op.name]||null):null;
  const generic={best:{he:'פתח מרכז, פתח כלים והצרח מוקדם; למד קודם את קו הליבה.',en:'Fight for the centre, develop and castle early; learn the main line first.'},study:{he:'למד קודם את קו הליבה (⭐) של הפתיחה.',en:'Learn the main starred line first.'}};
  const R=rec||generic;
  const syncLabel={local:en?'Local only — sign in to sync':'מקומי בלבד — התחבר כדי לסנכרן',loading:en?'Syncing…':'מסנכרן…',saving:en?'Saving…':'שומר…',synced:en?'☁ Synced to your account':'☁ מסונכרן לחשבון שלך',error:en?'Sync problem — saved on this device':'בעיית סנכרון — נשמר במכשיר זה'}[sync];
  function ring(n,total,done){const r=18,c=2*Math.PI*r,f=total?n/total:0;return h('svg',{width:44,height:44,viewBox:'0 0 44 44','aria-hidden':'true'},h('circle',{cx:22,cy:22,r,fill:'none',stroke:'var(--hairline)','stroke-width':4}),h('circle',{cx:22,cy:22,r,fill:'none',stroke:done?'var(--status-success)':'var(--primary)','stroke-width':4,'stroke-dasharray':`${c*f} ${c}`,'stroke-linecap':'round',transform:'rotate(-90 22 22)'}),h('text',{x:22,y:26,'text-anchor':'middle','font-size':done?16:11,fill:done?'var(--status-success)':'var(--ink)'},done?'✓':`${n}/${total}`));}
  const list=h('div',{className:'open-list'},data.map((o,i)=>{const p=progressOf(o);return h('button',{key:o.id,className:'open-item'+(i===oi?' selected':'')+(p.done?' done':''),onClick:()=>{setOi(i);startLine(0);setCelebrate(null);setLearn(false);}},ring(p.n,p.total,p.done),h('span',{className:'open-meta'},h('b',null,o.name),h('small',null,(o.color==='w'?(en?'You play White':'אתה משחק לבן'):(en?'You play Black':'אתה משחק שחור'))+(p.done?(en?' • Completed':' • הושלם'):''))));}));
  const stageNames=en?['Learn','Practice unaided','Hardest moves','Reconstruct']:['למד','תרגל בלי עזרה','המסעים הקשים','שחזר'];
  const stageKeys=['learn','practice','review','reconstruct'];
  const nextLine=op&&line?nextRecommended(lines,new Set(lines.filter(l=>isLearned(op,l)).map(l=>l.id)),line.id):null;
  const loopPanel=quiz&&loop&&line?h('section',{className:'open-loop','data-opening-loop':loop.stage,'aria-label':en?'Opening unit':'יחידת פתיחה'},
    h('div',{className:'open-loop-stages'},stageKeys.map((k,i)=>h('span',{key:k,className:'open-loop-stage'+(loop.stage===k?' active':stageKeys.indexOf(loop.stage)>i||loop.stage==='complete'?' done':'')},(i+1)+'. '+stageNames[i]))),
    h('progress',{className:'open-loop-progress',max:1,value:loopProgress(loop,moves.length,userIsWhite),'aria-label':en?'Unit progress':'התקדמות היחידה'}),
    h('div',{className:'open-loop-meta'},
      h('span',null,userIsWhite?(en?'You play White — board from your side':'אתה משחק לבן — הלוח מהצד שלך'):(en?'You play Black — board from your side':'אתה משחק שחור — הלוח מהצד שלך')),
      h('span',null,loop.stage==='complete'?(en?'Unit complete':'היחידה הושלמה'):(()=>{const d=stageDecisions(loop,moves.length,userIsWhite);return (en?'Decision ':'החלטה ')+Math.min(d.done+1,Math.max(d.total,1))+'/'+d.total+(en?' in this stage':' בשלב הזה');})()),
      h('span',null,(en?'Mistakes ':'טעויות ')+loop.wrongAttempts),
      h('span',null,(en?'Hint cost ':'עלות רמזים ')+loop.hintCost)),
    loop.reconstructPass>1&&(loop.stage==='review'||loop.stage==='reconstruct')&&h('p',{className:'open-loop-repeat',role:'status'},loop.stage==='review'?(en?'Repeating because the reconstruction had mistakes: fix these moves first.':'חוזרים כי בשחזור היו טעויות: קודם מתקנים את המסעים האלה.'):(en?'Second reconstruction: play the whole line cleanly from the start.':'שחזור שני: שחק את כל הקו נקי מההתחלה.')),
    loop.stage==='learn'&&h('div',{className:'open-loop-card'},
      h('p',{className:'open-loop-card-title'},en?'First, watch the line: ':'קודם רואים את הקו: ',line.name),
      line.idea&&h('p',{className:'muted'},line.idea),
      h('p',{className:'open-loop-moves',dir:'ltr'},moves.map((m,i)=>(i%2===0?(i/2+1)+'. ':'')+m).join(' ')),
      h('p',{className:'muted'},en?'Play each shown move on the board. Then confirm you understood, and recall it flashcard-style.':'שחק כל מסע מוצג על הלוח. אחר כך תאשר שהבנת, ותזכור אותו כמו כרטיסיות.')),
    understoodGate&&h('div',{className:'open-loop-card open-understood',role:'status'},
      h('p',{className:'open-loop-card-title'},en?'That is the line.':'זה הקו.'),
      h('p',{className:'open-loop-moves',dir:'ltr'},moves.map((m,i)=>(i%2===0?(i/2+1)+'. ':'')+m).join(' ')),
      h('button',{className:'primary open-understood-btn',onClick:()=>{setUnderstoodGate(false);setPly(0);setLoopMark(null);setMsg(en?'Now practice without help — recall it.':'עכשיו תרגל בלי עזרה — זכור את המסע.');setMsgKind('stage');}},en?'Understood — start recall':'הבנתי — מתחילים לזכור')),
    !understoodGate&&loop.stage!=='learn'&&loop.stage!=='complete'&&ply<moves.length&&(ply%2===0)===userIsWhite&&h('p',{className:'open-loop-prompt'},en?'Your move — recall the line.':'המסע שלך — זכור את הקו.'),
    loop.stage==='learn'&&ply<moves.length&&(ply%2===0)===userIsWhite&&h('p',{className:'open-loop-show'},en?'Play: ':'שחק: ',h('b',{dir:'ltr'},moves[ply]),line.moves[ply]?.[1]?h('span',{className:'muted'},' — '+line.moves[ply][1]):null),
    loop.stage==='complete'&&h('div',{className:'open-loop-complete',role:'status'},
      h('p',{className:'open-loop-complete-title'},'✓ '+(en?'Unit complete: ':'היחידה הושלמה: ')+line.name),
      h('p',{className:'muted'},en?'Learned, recalled, hardest moves fixed, line reconstructed.':'למדת, זכרת בלי עזרה, תיקנת את המסעים הקשים ושחזרת את הקו.')),
    loop.stage==='complete'&&h('div',{className:'row open-loop-done'},
      nextLine&&h('button',{className:'primary open-loop-next',onClick:()=>{startLine(lines.indexOf(nextLine));}},en?'Next unit: '+nextLine.name:'היחידה הבאה: '+nextLine.name),
      h('button',{onClick:()=>{try{localStorage.removeItem(loopKey());}catch{} setLoop(null);setQuiz(false);setTimeout(startQuiz,0);}},en?'Repeat unit':'חזור על היחידה'),
      h('button',{onClick:()=>{setQuiz(false);setLoop(null);setPly(0);}},en?'Back to lines':'חזרה לקווים'))):null;
  const detail=!op?h('div',{className:'panel'},h('p',{className:'muted'},en?'Pick an opening to study. Learn its core lines (⭐, topped up to at least 6) to complete it.':'בחר פתיחה ללימוד. למד את הקווים המסומנים בכוכב כדי להשלים אותה.')):h('div',{className:'open-detail'},
    celebrate===op.id||(progressOf(op).done)?h('section',{className:'panel open-done'},h('h2',null,'✅ '+(en?`You completed ${op.name}!`:`סיימת את ${op.name}!`)),h('p',null,h('b',null,en?'Best response against it: ':'מה הכי טוב נגדה: '),en?R.best.en:R.best.he),h('p',null,h('b',null,en?'Study next: ':'ללמוד עכשיו: '),en?R.study.en:R.study.he),!rec&&h('small',{className:'muted'},en?'(General advice — no specific entry yet.)':'(עצה כללית — אין עדיין המלצה ייעודית.)')):null,
    !quiz&&h('div',{className:'panel'},h('p',{className:'muted'},op.oneLiner||''),h('p',{className:'muted open-order-note'},en?'Recommended order first — every line stays open.':'הסדר המומלץ קודם — כל קו נשאר פתוח.'),h('div',{className:'open-lines'},recommendedOrder(lines).map(l=>{const i=lines.indexOf(l);const isNext=nextRecommended(lines,new Set(lines.filter(x=>isLearned(op,x)).map(x=>x.id)))?.id===l.id;return h('button',{key:l.id,className:'open-line'+(i===li?' selected':'')+(isNext?' next':''),onClick:()=>startLine(i)},(isLearned(op,l)?'✓ ':'')+(l.star?'⭐ ':'')+(isNext?'▶ ':'')+l.name);}))),
    line&&h('div',{className:'panel'},h('h3',null,line.name),!quiz&&h('button',{className:'primary','data-path':'line',onClick:()=>setSession({op,line})},en?'Guided decisions · Hebrew':'שיעור מודרך על הלוח'),line.idea&&!learn&&h('p',{className:'muted'},line.idea),loopPanel,h('div',{className:'board-wrap open-board-wrap'},h('div',{ref:boardRef,className:'board'})),
      h('div',{className:'row'},h('button',{disabled:quiz||ply<=0,onClick:()=>setPly(ply-1)},'◀'),!quiz&&h('span',{className:'muted'},`${ply}/${moves.length}`),h('button',{disabled:quiz||ply>=moves.length,onClick:()=>setPly(ply+1)},'▶'),!quiz?h('button',{className:'primary',onClick:startQuiz},en?'Start unit: learn → practice → review → reconstruct':'התחל יחידה: למד ← תרגל ← חזור על הקשים ← שחזר'):h('button',{onClick:()=>{setQuiz(false);setLoop(null);setUnderstoodGate(false);setPly(0);}},en?'Stop':'עצור'),!quiz&&h('button',{className:'open-learn-toggle','aria-pressed':learn,onClick:()=>{setLearn(!learn);setPly(0);}},learn?(en?'Close learn mode':'סגור מצב לימוד'):(en?'Learn this line':'למד את הקו'))),
      learn&&!quiz&&h(OpeningLearn,{op,line,ply,setPly,en}),
      !quiz&&ply>0&&h('p',{className:'muted'},moves.slice(0,ply).map((m,i)=>(i%2===0?`${i/2+1}. `:'')+m).join(' ')),
      ply>0&&line.moves[ply-1]?.[1]&&!quiz&&!learn&&h('p',null,line.moves[ply-1][1]),
      quiz&&ply<moves.length&&(ply%2===0)===userIsWhite&&      h('p',{className:'muted'},en?'Move a piece on the board: drag it, or tap the piece and then the target square. Keyboard: arrows and Enter.':'הזז כלי על הלוח: גרור אותו, או הקש על הכלי ואז על משבצת היעד. במקלדת: חיצים ו-Enter.'),
            quiz&&loop&&!understoodGate&&loop.stage!=='learn'&&loop.stage!=='complete'&&ply<moves.length&&(ply%2===0)===userIsWhite&&h('div',{className:'row'},h('button',{type:'button',onClick:hint},(en?'Hint ':'רמז ')+Math.min(3,loop.hintLevel+1)+'/3')),
      (msg||quiz)&&h('p',{className:'open-msg '+msgKind+(msg?'':' open-msg-empty'),role:'status','aria-live':'polite'},msg||'\u00a0'),
      !isLearned(op,line)&&!quiz&&h('p',{className:'muted'},en?'One unit: learn it, recall it unaided, fix the hardest moves, then reconstruct the whole line.':'יחידה אחת: לומדים, זוכרים בלי עזרה, מתקנים את המסעים הקשים, ואז משחזרים את כל הקו.')),
    op&&(isLearned(op,line)||progressOf(op).done)&&h(OpeningBotPracticeCard,{op,line:isLearned(op,line)?line:null,userIsWhite,en,onStartPractice:onStartBotPractice})
  );
  return h('div',{className:'app-shell openings-shell'},h('header',{className:'topbar'},h(ProductBrand,{section:en?'Openings':'פתיחות'}),h('div',{className:'top-actions'},h('span',{className:'stage-pill'},syncLabel),h('button',{onClick:onBack},en?'Back':'חזרה'))),
    h('main',{className:'content openings-content'},h('section',{className:'hero-row openings-hero'},h('div',null,h('span',{className:'eyebrow'},'OPENINGS'),h('h1',null,en?'Opening trainer':'מאמן פתיחות'),h('p',{className:'muted'},en?`Completed ${totalDone} of ${data.length} openings. An opening is complete when all its core lines (⭐, at least 6 per opening) are learned.`:`הושלמו ${totalDone} מתוך ${data.length} פתיחות. פתיחה נחשבת גמורה כשכל קווי הליבה שלה (⭐, לפחות 6) נלמדו.`))),
      data.length>0&&!quiz&&h('section',{className:'panel naj-entry'},
        h('div',null,h('strong',null,en?'Guided opening lessons · Hebrew':'שיעורים מודרכים בכל פתיחה'),
          h('div',{className:'muted'},en?'Choose a variation and play through the continuation.':'בחר פתיחה ווריאציה, תרגל את שני הצדדים ופתור אתגר בעמדת הסיום. ההתקדמות בשיעור נשמרת במכשיר.')),
        h('select',{'aria-label':en?'Lesson opening':'פתיחה לשיעור',value:oi,onChange:e=>{
          setOi(Number(e.target.value));startLine(0);setCelebrate(null);setLearn(false);
        }},h('option',{value:-1,disabled:true},en?'Choose opening':'בחירת פתיחה'),
          data.map((o,i)=>h('option',{key:o.id,value:i},o.name))),
        line&&h('select',{'aria-label':en?'Lesson variation':'וריאציה לשיעור',value:li,onChange:e=>startLine(Number(e.target.value))},
          lines.map((l,i)=>h('option',{key:l.id,value:i},l.name))),
        line?h('button',{className:'primary','data-path':'selected',onClick:()=>setSession({op,line})},en?'Start lesson':'לשיעור המודרך'):
          najdorf&&h('button',{'data-path':'najdorf',onClick:()=>setSession({op:sicilian,line:najdorf})},en?'Example · Najdorf':'לדוגמה · ניידורף')),
      loadError&&h('div',{className:'panel',role:'alert'},h('p',null,en?'Could not load openings. Check your connection and try again.':'טעינת הפתיחות נכשלה. בדוק את החיבור ונסה שוב.'),h('button',{className:'primary',onClick:()=>setLoadTry(t=>t+1)},en?'Retry':'נסה שוב')),
      openingStreak.status!=='idle'&&h('section',{className:'panel','data-opening-streak':openingStreak.status,role:openingStreak.status==='error'?'alert':'status'},
        h('p',null,({
          saving:en?'Verifying opening completion for your daily streak...':'מאמת את השלמת הפתיחה לרצף היומי...',
          accepted:en?'Opening completion verified. Your daily streak is updated; your learning progress and personal best are preserved.':'השלמת הפתיחה אומתה. הרצף היומי עודכן; התקדמות הלימוד והשיא האישי נשמרו.',
          pending:en?'Opening completion is saved on this device and awaiting verification. It does not count as a day yet.':'השלמת הפתיחה נשמרה במכשיר וממתינה לאימות. היא עדיין לא נספרת כיום פעילות.',
          disabled:en?'Daily streak is not enabled on the server. Your learning progress is unchanged; the activity remains queued.':'הרצף היומי לא הופעל בשרת. התקדמות הלימוד לא השתנתה; הפעילות נשארת בתור.',
          error:en?'Could not verify or queue this activity. Your learning progress is preserved. No existing queued activity was deleted.':'לא ניתן לאמת או להוסיף את הפעילות לתור. התקדמות הלימוד נשמרה ולא נמחקה פעילות קיימת מהתור.',
        })[openingStreak.status]),
        openingStreak.pending>0&&h('p',{className:'muted'},en?`${openingStreak.pending} pending; the server receipt date is used, not the offline completion date.`:`${openingStreak.pending} בהמתנה; התאריך שייספר הוא יום הקבלה בשרת, לא יום ההשלמה ללא חיבור.`),
        openingStreak.error&&openingStreak.status==='error'&&h('p',{className:'muted'},openingStreak.error),
        ['pending','error','disabled'].includes(openingStreak.status)&&h('button',{onClick:()=>{void openingStreakClient.current?.flush();}},en?'Retry verification':'נסה אימות שוב')),
      h('div',{className:'open-grid'+(quiz?' unit-active':'')},quiz?null:list,detail)));
}

function AccountPage({user,onLogout,onDeleted}){
  const en=getLang()==='en'; const [confirm,setConfirm]=useState(false); const [busy,setBusy]=useState(false); const [msg,setMsg]=useState('');
  const del=async()=>{if(!confirm)return;setBusy(true);const r=await postJson('/api/auth',{action:'delete',confirm:true});setBusy(false);if(r.ok){onDeleted();}else setMsg(en?'Could not delete the account.':'לא הצלחתי למחוק את החשבון.');};
  return h('div',{className:'app-shell'},h('header',{className:'topbar'},h(ProductBrand,{section:'Veyra Chess'}),h('div',{className:'top-actions'},h(GlobalLanguageButton),h('button',{onClick:onLogout},en?'Sign out':'יציאה'))),h('main',{className:'content auth-page'},h('section',{className:'auth-card'},h('h1',null,en?'Your account':'החשבון שלך'),h('p',null,`${user?.email||''}`),h('p',{className:'small-muted'},en?'Your account profile and training data are kept while the account exists and are used by Veyra Coach, Adaptive Bots and training systems.':'פרופיל החשבון ונתוני האימון נשמרים כל עוד החשבון קיים ומשמשים את Coach, Adaptive Bots ומערכות האימון של Veyra.'),h('p',{className:'small-muted'},en?'You can request full account deletion below.':'אפשר לבקש מחיקה מלאה של החשבון והנתונים למטה.'),h('div',{className:'delete-box'},h('label',{className:'consent-row'},h('input',{type:'checkbox',checked:confirm,onChange:e=>setConfirm(e.target.checked)}),h('span',null,en?'I understand this permanently deletes my active Veyra account data.':'אני מבין/ה שהפעולה תמחק לצמיתות את נתוני חשבון Veyra הפעילים.')),h('button',{className:'danger',disabled:!confirm||busy,onClick:del},busy?(en?'Deleting...':'מוחק...'):(en?'Delete account':'מחק חשבון')),msg&&h('div',{className:'auth-message error'},msg)))));
}

function SetupRequiredPage(){const en=getLang()==='en';return h('div',{className:'app-shell auth-shell'},h('div',{className:'auth-top-controls'},h(GlobalLanguageButton)),h('main',{className:'content auth-page'},h('section',{className:'auth-card'},h('h1',null,en?'One last setup step':'נשאר שלב הגדרה אחד'),h('p',null,en?'The account system is not connected yet. Add the required Supabase variables in Netlify before users can register.':'מערכת החשבונות עדיין לא מחוברת. צריך להוסיף את משתני Supabase הדרושים ב־Netlify לפני שמשתמשים יכולים להירשם.'),h('pre',{className:'setup-code'},`SUPABASE_URL=...\nSUPABASE_ANON_KEY=...\nSUPABASE_SECRET_KEY=...\nADMIN_EMAIL=orennzb@gmail.com\nADMIN_PASSWORD_HASH=...\nADMIN_SESSION_SECRET=...\nSITE_URL=https://YOUR-SITE.netlify.app`),h('a',{href:'/SETUP_FOR_BEGINNERS.md',target:'_blank'},en?'Open the setup guide':'פתח את מדריך ההתקנה'))));}

function DnaCourseRecommendation({state, onOpen}) {
  const course = buildPersonalizedBotCourses({evolutionState:state, ChessCtor:Chess})[0];
  const example = course?.lessons[0];
  return h(React.Fragment, null,
    example?.sourceOpportunityCount > 0 && h('section', {className:'dna-course-recommendation', 'data-dna-recommendation':'true'},
      h('h2', null, 'המלצה אישית מובילה'), h('p', null, course.dnaReasonHe), h('p', null, example.sourceGameLabelHe),
      h('button', {className:'primary', onClick:() => onOpen('leading')}, 'פתח את התרגול האישי ←')),
    state?.inProgressLesson && h('button', {onClick:() => onOpen('resume')}, 'המשך את השיעור השמור')
  );
}

function App(){
 const [authReady,setAuthReady]=useState(false);
 const [authConfigured,setAuthConfigured]=useState(false);
 const [authUser,setAuthUser]=useState(null);
 const [authStage,setAuthStage]=useState(()=>{try{return new URLSearchParams(location.search).get('reset')?'reset':'welcome';}catch{return 'welcome';}});
 const [authOffline,setAuthOffline]=useState('');
 const [authSyncNonce,setAuthSyncNonce]=useState(0);
 const authGenRef=useRef(0);
 const offlineModeRef=useRef(false);
 const [authMode,setAuthMode]=useState('signup');
 const [verifyEmail,setVerifyEmail]=useState('');
 const [page,setPage]=useState('home');
  const [blindfoldBotId,setBlindfoldBotId]=useState(null);
 const [pgn,setPgn]=useState('');
 const [game,setGame]=useState(()=>new Chess());
 const [history,setHistory]=useState([]);
 const [{times:moveClocks,customStart},setMoveClocks]=useState({times:[] as string[],customStart:false});
 const [selected,setSelected]=useState(-1);
 const [analysisState,setAnalysis]=useState(null);
 const analysis=analysisState?.history===history?analysisState:null;
 const [trapReview,setTrapReview]=useState(null);
 const trapRows=trapReview?.analysis===analysis&&analysis?trapReview.rows:null;
 const [analyzing,setAnalyzing]=useState(false);
 const [practicing,setPracticing]=useState(false);
 const [chartOpen,setChartOpen]=useState(true);
 function enterReview(index:number){
   setSummaryOpen(false);
   setChartOpen(false);
   selectReview(index,true);
 }
 const reviewRun=useRef(0);
 const reviewAnchor=useRef(null);
 const [reviewProgress,setReviewProgress]=useState({done:0,failed:false});
 function focusBoard(){
   requestAnimationFrame(()=>{
     const target=reviewAnchor.current;
     target?.focus({preventScroll:true});
     target?.scrollIntoView({block:'start',behavior:'instant'});
   });
 }
 function selectReview(index:number, focus=false){
   setCoach(null);setExplainMode('normal');setSelected(index);
   if(focus)focusBoard();
 }
 useEffect(()=>{
   reviewRun.current++;
   setAnalyzing(false);setChartOpen(true);setSummaryOpen(false);setReviewProgress({done:0,failed:false});
   if(page==='review'&&history.length)focusBoard();
 },[history,authUser?.id,page]);
 const [status,setStatus]=useState('מוכן. הדבק PGN או בחר משחק מ-Chess.com.');
 const [username,setUsername]=useState(localStorage.getItem('chesscom_username')||'');
 const [lichessUsername,setLichessUsername]=useState(localStorage.getItem('lichess_username')||'');
 const [archiveProvider,setArchiveProvider]=useState(()=>{
   const saved=localStorage.getItem('veyra_archive_provider_v1');
   if(saved==='lichess'||saved==='chesscom')return saved;
   return localStorage.getItem('chesscom_username')?'chesscom':localStorage.getItem('lichess_username')?'lichess':'chesscom';
 });
 const [archiveGames,setArchiveGames]=useState([]);
 const [dailyReview,setDailyReview]=useState(null as any);
 const dailyReviewRunRef=useRef(null);
 const [dailyDate,setDailyDate]=useState(()=>yesterdayLocalDate());
 useEffect(()=>{
   const timer=setInterval(()=>setDailyDate(yesterdayLocalDate()),30000);
   return ()=>clearInterval(timer);
 },[]);
 const dailyName=(archiveProvider==='chesscom'?username:lichessUsername).trim().toLowerCase();
 const dailyScope=React.useMemo(()=>({owner:authUser?.id||'guest',provider:archiveProvider,name:dailyName,date:dailyDate}),
   [authUser?.id,archiveProvider,dailyName,dailyDate]);
 const currentScope=useRef(dailyScope);
 currentScope.current=dailyScope;
 const [archiveLoading,setArchiveLoading]=useState(false);
 const [archiveError,setArchiveError]=useState('');
 const [archiveWarning,setArchiveWarning]=useState('');
 const [archiveLoadedProvider,setArchiveLoadedProvider]=useState('');
 useEffect(()=>{if(archiveGames.length)return;const name=archiveProvider==='chesscom'?username.trim():lichessUsername.trim();const cached=loadArchiveCache(authUser?.id||'guest',archiveProvider,name);if(cached.length){setArchiveGames(cached);setArchiveLoadedProvider(archiveProvider);}},[authUser?.id,archiveProvider]);
 const [activeArchiveGame,setActiveArchiveGame]=useState(null);
 const [archiveReviews,setArchiveReviews]=useState(()=>{try{const value=JSON.parse(localStorage.getItem('veyra_archive_reviews_v1')||'{}');return value&&typeof value==='object'?value:{};}catch{return {};}});
 const [archiveSource,setArchiveSource]=useState(null);
 const [puzzleBest,setPuzzleBest]=useState(()=>readPuzzleBest());
 const [dnaReport,setDnaReport]=useState(null);
 const [decisiveEnabled,setDecisiveEnabled]=useState(false);
 const [weeklyEnabled,setWeeklyEnabled]=useState(false);
 useEffect(()=>{getJson('/api/features').then(r=>{setDecisiveEnabled(r.ok&&r.data?.decisiveMoments===true);setWeeklyEnabled(r.ok&&r.data?.weeklyReport===true);});},[]);
 const [dnaStatus,setDnaStatus]=useState('עדיין לא נוצר דוח DNA בחשבון הזה.');
 const [dnaError,setDnaError]=useState('');
 const [statsLoading,setStatsLoading]=useState(false);
 const [includeBullet,setIncludeBulletState]=useState(()=>loadIncludeBullet());
 const setIncludeBullet=(value)=>{setIncludeBulletState(value);saveIncludeBullet(value);};
 const dnaLoadRequestRef=useRef(0);
 const [dnaRunning,setDnaRunning]=useState(false);
 const [dnaProgress,setDnaProgress]=useState({done:0,total:0});
 const [dnaCustomCounts,setDnaCustomCounts]=useState(DEFAULT_DNA_CUSTOM_COUNTS);
 const dnaPoolRef=useRef(null as DnaWorkerPool|null);
 const dnaOwnerRef=useRef(authUser?.id||null);
 const dnaCancelRef=useRef(false);
 const dnaRunLockRef=useRef(false);
 const [accountLanguage,setAccountLanguage]=useState(()=>getLang());
 const [syncSettingsUserId,setSyncSettingsUserId]=useState(null);
 const [accountSyncStatus,setAccountSyncStatus]=useState('idle');
 const [learnEnabled,setLearnEnabled]=useState(false);
 const [learnProgress,setLearnProgress]=useState(readLearnProgress);
 const [dnaPlanEnabled,setDnaPlanEnabled]=useState(false);
 const [mistakeReviewEnabled,setMistakeReviewEnabled]=useState(false);
 const [mistakeReview,setMistakeReview]=useState(readMistakeReview);
 useEffect(()=>{getJson('/api/learning-path').then(r=>{setLearnEnabled(r.ok&&r.data?.enabled===true);setDnaPlanEnabled(r.ok&&r.data?.dnaPlan===true);setMistakeReviewEnabled(r.ok&&r.data?.mistakeReview===true);});},[]);
 const accountSyncTimer=useRef(null);
 const [savedGames,setSavedGames]=useState([]);
 const [summaryOpen,setSummaryOpen]=useState(false);
 const [explainMode,setExplainMode]=useState('normal');
 const [coachEnabled,setCoachEnabled]=useState(false); const [coachState,setCoach]=useState(null as null|{variants?:any[];continuation?:boolean;playing?:boolean;ply:number;step:number;loading:boolean;error:string;ex:any;exReply?:any;diag?:Diagnosis|null;good?:GoodDiagnosis|null;line?:'best'|'reply';ms?:number});
 const [coachSummary,setCoachSummary]=useState(null as null|SummaryState); const coachSummaryRun=useRef(0);
 useEffect(()=>{coachSummaryRun.current++; setCoachSummary(null);},[analysis,history]);
 // The good moves of the player's side (✓ / ! / !!), found once per analysed game; the move list can show only them.
 const coachCache=useRef(new Map()); const goodScanRun=useRef(0);
 const [goodScan,setGoodScan]=useState(null as null|{loading:boolean;done:number;total:number;items:Record<number,GoodDiagnosis>});
 const [moveFilter,setMoveFilter]=useState('all');
 const [perspective,setPerspective]=useState(null);
 const identity=reviewResult(game,activeArchiveGame,[username,lichessUsername,'אני','You'],perspective?.history===history?perspective.side:undefined);
 const [hiddenMarks,setHiddenMarks]=useState([] as string[]);
 const coach=coachState?.ply===selected?coachState:null;
 const coachActive=coach?(coach.line==='reply'&&coach.exReply?coach.exReply:coach.ex):null;
 useEffect(()=>{getJson('/api/coach-flags').then(r=>setCoachEnabled(r.ok&&r.data?.explain===true)).catch(()=>{});},[]);
 useEffect(()=>{setCoach(null);},[selected,history,page,identity.side]);
 const [book,setBook]=useState(null);
 useEffect(()=>{
   if(page==='review'&&!book)fetch('/data/openings.json').then(r=>r.json()).then(rows=>setBook(new Set(rows.map(x=>x.m.trim())))).catch(()=>setBook(new Set()));
 },[page,book]);
 const lineCache=useRef(new Map());
 const [lineData,setLineData]=useState(null);
 useEffect(()=>{lineCache.current.clear();},[history]);
 useEffect(()=>{
   if(!coachActive)return;
   const steps=coachActive.steps;
   const key=steps[0].fenBefore+' '+steps.map(s=>s.uci).join(' ');
   let live=true;
   let pending=lineCache.current.get(key);
   if(!pending){
     const board=new Chess(steps[0].fenBefore);
     for(const s of steps)board.move({from:s.from,to:s.to,promotion:s.uci[4]});
     pending=analyzeGameMoves(board.history({verbose:true}),{Chess,analyzePosition,openingLines:book||new Set(),
       onMoveAnalyzed:(index,total,row)=>{if(live)setLineData(old=>({line:coachActive,rows:[...(index?old?.rows||[]:[]),row]}));}});
     if(lineCache.current.size>=12)lineCache.current.delete(lineCache.current.keys().next().value);
     lineCache.current.set(key,pending);
   }
   pending.then(rows=>{if(live)setLineData({line:coachActive,rows});},()=>{
     if(lineCache.current.get(key)===pending)lineCache.current.delete(key);
     if(live)setLineData({line:coachActive,error:true});
   });
   return ()=>{live=false;};
 },[coachActive,book]);
 const totalSteps=coachActive?.steps.length||0;
 const seek=(step:number)=>setCoach(c=>c?{...c,step:Math.max(0,Math.min(totalSteps,step)),playing:false}:c);
 const switchLine=(line)=>setCoach(c=>c?{...c,line,step:1,playing:false}:c);
 useEffect(()=>{
   if(!coach?.playing||!coachActive||coach.step>=totalSteps)return;
   const timer=setTimeout(()=>setCoach(c=>c===coach?{...c,step:c.step+1,playing:c.step+1<totalSteps}:c),2000);
   return ()=>clearTimeout(timer);
 },[coach,coachActive,totalSteps,page]);
 function marks(fen:string){
   const m=history[selected],a=analysis?.moves?.[selected];
   if(!m)return [];
   return reviewMarks(Chess,m.from+m.to+(m.promotion||''),coachActive?coach.ex?.steps[0]?.uci:a?.bestUci,a?.afterBestUci,fen,explainMode,coachActive,coach?.step||0,coach?.line==='reply');
 }
 const [gateOpen,setGateOpen]=useState(true);
 const [bots,setBots]=useState([]);
 const [storedBot,setSelectedBot]=useState(null);
 const selectedBot=storedBot?.ownerUserId && storedBot.ownerUserId!==authUser?.id ? null : storedBot;
 useEffect(()=>{if(storedBot?.ownerUserId && storedBot.ownerUserId!==authUser?.id){setSelectedBot(null);setPage('bots');}},[storedBot,authUser?.id]);
 const [defeatedBots,setDefeatedBots]=useState(()=>getDefeatedBots());
 const [botGroupFilter,setBotGroupFilter]=useState('all');
 const [playerSide,setPlayerSide]=useState('white');
 useEffect(()=>{coachCache.current=new Map(); goodScanRun.current++; setGoodScan(null); setMoveFilter('all');},[analysis,history,identity.side]);
 useEffect(()=>{ if(coachEnabled&&analysis?.moves?.length&&analysis.moves.length===history.length) scanGoodMoves(); },[analysis,coachEnabled,identity.side]);
 const [clockMinutes,setClockMinutes]=useState(10);
 const [botStart,setBotStart]=useState(null); const botStartDone=useRef(false);
 const [botCoachDefault,setBotCoachDefault]=useState(false);
 const [activeMicroMission,setActiveMicroMission]=useState(null as ActiveMicroMission|null);
 const { orenBaselineProfile, publicOrenBot, monthlyOwnerId, isOwnerAccount, evolutionState, isBrowserOffline, microLoop, updateEvolutionState, handleToggleMicroStep } = usePlayerEvolution(authUser?.id || null, dnaOwnerRef);
 const [courseEntry,setCourseEntry]=useState('list');
 const courseLaunchContext=useRef(null);
 courseLaunchContext.current={page,uid:authUser?.id,lesson:evolutionState?.inProgressLesson?.lessonId};

 const launchCustomBotGame=(botObj,customStart=null,sideOverride=null,enableCoach=false,source='bots',mission:ActiveMicroMission|null=null)=>{if(sideOverride)setPlayerSide(sideOverride);setSelectedBot(botObj);setBotStart(customStart);setBotCoachDefault(Boolean(enableCoach));setActiveMicroMission(mission);setBotGameSource(source);setPage('botgame');};
 useEffect(()=>{ if(page!=='bots'||!bots.length)return; const id=requestAnimationFrame(()=>{ const el=selectedBot?.slug?document.querySelector(`.bot-card[data-bot-slug="${selectedBot.slug}"]`):null; if(el) el.scrollIntoView({block:'center'}); else window.scrollTo(0,0); }); return ()=>cancelAnimationFrame(id); },[page,bots.length]);
 const [botGameSource,setBotGameSource]=useState('bots');
 useEffect(()=>{ if(botStartDone.current||!bots.length)return; botStartDone.current=true; const r=botStartFromQuery(location.search,bots,Chess); if(r?.ok){setSelectedBot(r.bot);setPlayerSide(r.side);setBotStart({start:r.start,level:r.level});setPage('botgame');} },[bots]);
 useEffect(()=>{ if(page!=='botgame'){ if(botStart)setSelectedBot(null); setBotStart(null); setBotCoachDefault(false); setActiveMicroMission(null); } },[page]);
 const [extra,setExtra]=useState({});
 const [isAdmin,setIsAdmin]=useState(false);
 const [adminEmail,setAdminEmail]=useState('');
 const [adminPassword,setAdminPassword]=useState('');
 const [adminBotSlug,setAdminBotSlug]=useState('');
 const [adminBotDraft,setAdminBotDraft]=useState(null);
 const [adminStats,setAdminStats]=useState(null);
 const [accessRequests,setAccessRequests]=useState([]);
 const [issuedCodes,setIssuedCodes]=useState({});
 const [botUnlockedIndex,setBotUnlockedIndexState]=useState(getBotUnlockedIndex());
 const [adaptiveOptIn,setAdaptiveOptInState]=useState(isAdaptiveOptedIn());
 const boardRef=useRef(null); const boardObj=useRef(null); const overlayRef=useRef(null); const arrowRef=useRef(null);
 const gameRef=useRef(game);
 useEffect(()=>{gameRef.current=game;},[game]);
 useEffect(()=>{dnaOwnerRef.current=authUser?.id||null;dnaCancelRef.current=true;dnaPoolRef.current?.terminateAll();dnaPoolRef.current=null;dnaLoadRequestRef.current++;setStatsLoading(false);setDnaReport(null);setDnaError('');setDnaProgress({done:0,total:0});setDnaStatus('עדיין לא נוצר דוח DNA בחשבון הזה.');setDnaRunning(false);},[authUser?.id]);
 useEffect(()=>{if(page!=='learn'||!dnaPlanEnabled||!authUser?.id||dnaReport)return;const ownerId=authUser.id;dnaRequest('/api/chess-dna?action=latest',{timeoutMs:15000}).then(r=>{if(dnaOwnerRef.current===ownerId&&r.ok&&r.data?.report?.report_json)setDnaReport(r.data.report.report_json);});},[page,dnaPlanEnabled,authUser?.id]);
 useEffect(()=>{
   let cancelled=false;
   const check=async(recovering)=>{
     const gen=authGenRef.current;
     const status=await getJson('/api/auth?action=status');
     if(cancelled||gen!==authGenRef.current)return;
     if(isNetworkFailure(status)){enterOffline();return;}
     if(recovering&&!status.ok)return;
     setAuthConfigured(status.ok&&status.data?.configured===true);
     if(!(status.ok&&status.data?.configured===true)){setAuthReady(true);return;}
     const session=await getJson('/api/auth?action=session');
     if(cancelled||gen!==authGenRef.current)return;
     if(isNetworkFailure(session)){enterOffline();return;}
     if(session.ok&&session.data?.authenticated){saveOfflineSession(session.data.user);offlineModeRef.current=false;setAuthOffline('');setAuthUser(session.data.user);setAuthStage('app');if(recovering)setAuthSyncNonce(n=>n+1);}
     else if(recovering&&!session.ok){return;}
     else {clearOfflineSession();offlineModeRef.current=false;setAuthOffline('');setAuthUser(null);const back=googleReturn();if(back){setAuthMode(back==='google_complete'?'signup':'login');setAuthStage('auth');}else setAuthStage(s=>s==='reset'?'reset':'welcome');}
     setAuthReady(true);
   };
   const enterOffline=()=>{
     offlineModeRef.current=true;
     const snapshot=readOfflineSession();
     if(snapshot){setAuthConfigured(true);setAuthUser(snapshot);setAuthStage('app');setAuthOffline('session');}
     else setAuthOffline('none');
     setAuthReady(true);
   };
   const onOnline=()=>{if(offlineModeRef.current)check(true);};
   window.addEventListener('online',onOnline);
   check(false);
   return ()=>{cancelled=true;window.removeEventListener('online',onOnline);};
 },[]);
 useEffect(()=>{showOfflineBanner(authOffline==='session',getLang());});


 useEffect(()=>{
   let cancelled=false;
   (async()=>{
    try{ const r=await fetch('/api/bots',{cache:'no-store',credentials:'same-origin'}).catch(()=>null); if(r&&r.ok){ const data=await r.json().catch(()=>null); const arr=Array.isArray(data?.bots)?data.bots:[]; if(arr.length){ if(!cancelled)setBots(normalizeBotList(arr)); return; } } const fallback=await fetch(BOT_MANIFEST_URL,{cache:'no-store'}); if(!fallback.ok) throw new Error('bot manifest unavailable'); const arr=await fallback.json(); if(!Array.isArray(arr)) throw new Error('invalid bot manifest'); if(!cancelled)setBots(normalizeBotList(arr)); }catch(e){ if(!cancelled)setStatus('טעינת הבוטים נכשלה.'); }
   })();
   telemetry('app_open',{surface:'web'});
   return ()=>{cancelled=true};
 },[]);
 useEffect(()=>{setBotUnlockedIndexState(getBotUnlockedIndex());setAdaptiveOptInState(isAdaptiveOptedIn());},[page]);
 useEffect(()=>{if(page==='admin'&&isAdmin) loadAccessRequests();},[page,isAdmin]);
 // Admin has no button: it opens only on ADMIN_ROUTE, signed in as an allowlisted owner account (the server answers 404 to anyone else).
 useEffect(()=>{const open=()=>{if(location.hash!==ADMIN_ROUTE||!authUser)return;getJson('/api/admin-auth').then(r=>{if(!r.ok)return;if(r.data?.authenticated){setIsAdmin(true);setAdminEmail(r.data.email||'');}setPage('admin');});};open();window.addEventListener('hashchange',open);return()=>window.removeEventListener('hashchange',open);},[authUser?.id]);

 useEffect(()=>{
   if(page!=='review'||!boardRef.current || boardObj.current) return;
   const b=new Chessboard(boardRef.current,{position:game.fen(),orientation:COLOR.white,responsive:true,assetsUrl:'/vendor/cm-chessboard/',style:{borderType:BORDER_TYPE.none,cssClass:'default',showCoordinates:true,pieces:{file:'pieces/standard.svg'},animationDuration:260}});
   boardObj.current=b;
   b.enableMoveInput((ev)=>{
     const currentGame=gameRef.current;
     if(ev.type==='moveInputStarted'){
       ev.legalMoves=legalMoveHints(Chess,currentGame.fen(),ev.squareFrom);
       return currentGame.get(ev.squareFrom)!=null;
     }
     if(ev.type==='validateMoveInput'){
       try{
         const copy=new Chess(currentGame.fen()); const mv=copy.move({from:ev.squareFrom,to:ev.squareTo,promotion:ev.promotion||undefined});
         if(!mv) return false;
         const nextHistory=copy.history({verbose:true});
         setActiveArchiveGame(null); setGame(copy); setMoveClocks({times:[],customStart:false}); setHistory(nextHistory); setSelected(nextHistory.length-1); setAnalysis(null); setStatus('מהלך בוצע.');
         setTimeout(()=>drawOverlays(copy,nextHistory.length-1),20); return true;
       }catch{return false;}
     }
     return true;
   }, COLOR.white);
   return ()=>{try{b.destroy()}catch{};if(boardObj.current===b)boardObj.current=null;};
 },[page]);

 useEffect(()=>{ if(boardObj.current){ const view=selected>=0&&history.length ? positionAfterPly(history,selected) : game; const cv=coachActive?coachBoardView(coachActive,coach.step,coachArrowOpts()):null; const rv=!cv&&selected>=0&&history[selected]?reviewArrows({played:history[selected].from+history[selected].to+(history[selected].promotion||''),bestUci:analysis?.moves?.[selected]?.bestUci,afterBestUci:analysis?.moves?.[selected]?.afterBestUci,mode:explainMode}):null; const beforeFen=rv?.before?(history[selected].before||(selected>0?positionAfterPly(history,selected-1):new Chess()).fen()):null; boardObj.current.setPosition(cv?cv.fen:(beforeFen||view.fen()), true); const orientation=playerSide==='white'?COLOR.white:COLOR.black; if(boardObj.current.getOrientation()!==orientation)boardObj.current.setOrientation(orientation,false); const id=setTimeout(()=>cv?drawCoachArrows(marks(cv.fen)):drawOverlays(view,selected,rv),40);return ()=>clearTimeout(id);} },[game,history,selected,playerSide,explainMode,analysis,coach,trapRows]);
 // The better-move view ("הסבר מהלך") belongs to one move; moving on goes back to the normal board.
 useEffect(()=>{ setExplainMode('normal'); },[selected]);
 useEffect(()=>{ const fn=(e)=>{ if(page!=='review'||summaryOpen||practicing||e.defaultPrevented||e.target.closest?.('input,select,textarea,dialog,[contenteditable]'))return; if(e.key==='ArrowRight'){e.preventDefault();setSelected(v=>Math.min(history.length-1,v+1));} if(e.key==='ArrowLeft'){e.preventDefault();setSelected(v=>Math.max(0,v-1));} }; window.addEventListener('keydown',fn); return()=>window.removeEventListener('keydown',fn); },[history.length,page,summaryOpen,practicing]);

 function drawOverlays(g,index,rv=undefined){
   if(!overlayRef.current||!boardRef.current) return;
   const svg=overlayRef.current; while(svg.firstChild)svg.removeChild(svg.firstChild);
   const badgeLayer=svg.parentElement?.querySelector('.badge-layer'); if(badgeLayer) while(badgeLayer.firstChild) badgeLayer.removeChild(badgeLayer.firstChild);
   const a=analysis?.moves?.[index]; const mv=history[index];
   const rect=boardRef.current.getBoundingClientRect(); const size=Math.min(rect.width,rect.height); const sq=size/8;
   const orient=playerSide;
   const coord=(sqName)=>{ const file=sqName.charCodeAt(0)-97, rank=Number(sqName[1]); return orient==='white'?{x:(file+.5)*sq,y:(8-rank+.5)*sq}:{x:(7-file+.5)*sq,y:(rank-.5)*sq}; };
   if(!mv) return;
   // The same arrows as the coach (board-arrows.ts): the move just played is faded; the better move is shown only on
   // the position BEFORE the move ("הסבר מהלך"), next to the played move in red; the threat is the opponent's colour.
   const view=rv||reviewArrows({played:mv.from+mv.to+(mv.promotion||''),bestUci:a?.bestUci,afterBestUci:a?.afterBestUci,mode:explainMode});
   drawBoardArrows(svg,marks(g.fen()),size,orient==='black'?'black':'white');
   if(!a?.classification||view.before) return;
   const p=coord(mv.to); const badgeSize=Math.round(Math.min(30,Math.max(18,sq*0.36)));
   const squareBox=document.createElement('div'); squareBox.className='move-class-square'; squareBox.style.left=(p.x-sq/2)+'px'; squareBox.style.top=(p.y-sq/2)+'px'; squareBox.style.width=sq+'px'; squareBox.style.height=sq+'px'; squareBox.append(...Array.from(new DOMParser().parseFromString(moveClassBadgeHtml(a.classification,{size:badgeSize,lang:getLang()}),'text/html').body.childNodes));
   if(trapRows?.[index]?.result)squareBox.append(trickyBoardBadge(badgeSize,getLang()));
   svg.parentElement.querySelector('.badge-layer').appendChild(squareBox); setTimeout(()=>squareBox.style.opacity='1',10);
 }
 // What the coach panel's arrows mark as a mistake: on the better line of a mistake, the move he played (red);
 // on the line after his move, that first move.
 function coachArrowOpts(){
   if(!coach||!coach.diag) return {};
   const mv=history[coach.ply]; const playedUci=mv?mv.from+mv.to+(mv.promotion||''):null;
   return coach.line==='reply'&&coach.exReply?{firstIsMistake:true}:{mistakeUci:playedUci};
 }
 function drawCoachArrows(arrows){
   if(!overlayRef.current||!boardRef.current) return;
   const svg=overlayRef.current;
   const badgeLayer=svg.parentElement?.querySelector('.badge-layer'); if(badgeLayer) while(badgeLayer.firstChild) badgeLayer.removeChild(badgeLayer.firstChild);
   const rect=boardRef.current.getBoundingClientRect();
   drawBoardArrows(svg,arrows,Math.min(rect.width,rect.height),playerSide==='black'?'black':'white');
 }
 async function askEngine(req): Promise<any>{
   const worker=await getEngineWorker(); const id='coach-'+Math.random().toString(36).slice(2);
   return new Promise((resolve,reject)=>{ const handler=(e)=>{ if(e.data?.id!==id)return; worker.removeEventListener('message',handler); clearTimeout(timer); e.data.error?reject(new Error(e.data.error)):resolve(e.data.result); }; const timer=setTimeout(()=>{worker.removeEventListener('message',handler);reject(new Error('timeout'));},15000); worker.addEventListener('message',handler); worker.postMessage({id,...req}); });
 }
 // Separate engine exploration from the archived game. Only the current request can commit.
 async function calculateAhead(fen:string){
   const request={ply:selected,continuation:true,step:0,loading:true,error:'',ex:null};
   setExplainMode('normal'); setCoach(request);
   try{
     const pv=await engineLine(Chess,fen,askEngine);
     const moves=await extendLine(Chess,fen,pv,askEngine,LOOKAHEAD_PLIES);
     const ex=lookaheadLine(Chess,fen,moves,reviewSide());
     if(!ex)throw Error('empty line');
     setCoach(c=>c===request?{...request,loading:false,ex,playing:true}:c);
   }catch{setCoach(c=>c===request?{...request,loading:false,error:'לא התקבל המשך חוקי מהמנוע. נסה שוב.'}:c);}
 }
 async function explore(fen:string){
   const board=new Chess(fen);
   const alternatives=board.moves({verbose:true}).map(m=>m.from+m.to+(m.promotion||''));
   const request={ply:selected,continuation:true,step:0,loading:true,error:'',ex:null};
   setCoach(request);
   try{
     const lines=await askEngine({type:'variations',fen,alternatives});
     const variants=lines.map(r=>({depth:r.depth,ex:lookaheadLine(Chess,fen,r.pv,reviewSide())})).filter(v=>v.ex);
     if(!variants.length)throw Error();
     setCoach(c=>c===request?{...request,loading:false,variants,ex:variants[0].ex}:c);
   }catch{setCoach(c=>c===request?{...request,loading:false,error:'חישוב החלופות לא הושלם'}:c);}
 }
 const prepared=useRef(new Map());
 useEffect(()=>{prepared.current.clear();},[history,analysis,identity.side]);
 function prepareExplanation(){
   const ply=selected,mv=history[ply],me=reviewSide();
   const cache=prepared.current;
   if(cache.has(ply))return cache.get(ply);
   const fen=mv.before||(ply>0?positionAfterPly(history,ply-1):new Chess()).fen();
   const task=(async()=>{
     const pv=await engineLine(Chess,fen,askEngine);
     // Several moves ahead: the engine's line continued to LOOKAHEAD_PLIES half-moves, with a caption for each move.
     const longPv=await extendLine(Chess,fen,pv,askEngine,LOOKAHEAD_PLIES);
     const exBase=explainBestMove(Chess,fen,longPv,LOOKAHEAD_PLIES); const look=lookaheadLine(Chess,fen,longPv,me);
     let ex:any=exBase&&look?{...exBase,captions:look.captions}:exBase;
     // On a mistake, the coach's words (coach-words.ts) and the line after the move he played; on a strong move, what he did well (coach-good.ts).
     let diag=null, exReply=null, good=null;
     if(me===mv.color)try{ const d=await coachDiagnose(ply,pv); if(d){ diag=d.diag; const after=await extendLine(Chess,d.afterFen,d.replyLine,askEngine,LOOKAHEAD_PLIES-1); exReply=lookaheadLine(Chess,fen,[d.playedUci,...after],me); } }catch{}
     if(!diag&&me===mv.color){ try{ const g=await coachGood(ply); if(g){ good=g.good; if(g.playedUci!==pv[0]){ const after=await extendLine(Chess,g.afterFen,g.replyLine,askEngine,LOOKAHEAD_PLIES-1); exReply=lookaheadLine(Chess,fen,[g.playedUci,...after],me); } } }catch{} }
     const played=mv.from+mv.to+(mv.promotion||'');
     if(!exReply&&ex&&played!==ex.steps[0]?.uci){
       const afterFen=mv.after||positionAfterPly(history,ply).fen();
       const reply=analysis?.moves?.[ply]?.afterBestUci;
       const after=await extendLine(Chess,afterFen,reply?[reply]:[],askEngine,LOOKAHEAD_PLIES-1).catch(()=>[]);
       exReply=lookaheadLine(Chess,fen,[played,...after],me);
     }
     if(!ex)throw Error('No line');
     return {ply,step:1,playing:false,loading:false,error:'',ex,exReply,diag,good,line:exReply?'reply':'best'};
   })();
   if(cache.size>=8)cache.delete(cache.keys().next().value);
   cache.set(ply,task);
   task.catch(()=>{if(cache.get(ply)===task)cache.delete(ply);});
   return task;
 }
 async function openCoach(mode:any='reply'){
   if(!history[selected])return;
   const request={ply:selected,step:0,loading:true,error:'',ex:null};
   const start=performance.now();
   setExplainMode('normal');setCoach(request);
   try{
     const ready=await prepareExplanation();
     setCoach(c=>c===request?{...ready,line:mode==='best'?'best':ready.line,ms:Math.round(performance.now()-start)}:c);
   }catch{setCoach(c=>c===request?{...request,loading:false,error:'המנוע לא הצליח לחשב את השורה. נסה שוב.'}:c);}
 }
 // The diagnosis of one of the player's mistakes: the engine's best line before it and the opponent's best line after it.
 async function coachDiagnose(ply,bestPv=null){
   const mv=history[ply]; const a=analysis?.moves?.[ply]; if(!mv||!a||!MISTAKE_CLASSES.includes(a.classification)) return null;
   const cache=coachCache.current,key='m'+ply; if(cache.has(key))return cache.get(key);
   const fen=mv.before||(ply>0?positionAfterPly(history,ply-1):new Chess()).fen();
   const after=new Chess(fen); try{ if(!after.move({from:mv.from,to:mv.to,promotion:mv.promotion||undefined})) return null; }catch{ return null; }
   const bestLine=bestPv||await engineLine(Chess,fen,askEngine);
   const replyLine=(after.isCheckmate()||!after.moves().length)?[]:await engineLine(Chess,after.fen(),askEngine);
   const me=fen.split(' ')[1]; const wb=a.whiteChanceBest??a.whiteChanceBefore??50, wa=a.whiteChanceAfter??50;
   const diag=diagnoseMistake(Chess,{fenBefore:fen,played:{from:mv.from,to:mv.to,promotion:mv.promotion||null},ply,classification:a.classification,moverChanceBest:me==='w'?wb:100-wb,moverChanceAfter:me==='w'?wa:100-wa,bestScore:a.bestScore,afterScore:a.afterScore,bestLine,replyLine});
   const r=diag?{diag,replyLine,afterFen:after.fen(),playedUci:mv.from+mv.to+(mv.promotion||'')}:null; cache.set(key,r); return r;
 }
 // What the player did well on one strong move (coach-good.ts): the opponent's best line after it is the evidence.
 async function coachGood(ply){
   const mv=history[ply]; const a=analysis?.moves?.[ply]; if(!mv||!a||!GOOD_CLASSES.includes(a.classification)) return null;
   const cache=coachCache.current,key='g'+ply; if(cache.has(key))return cache.get(key);
   const fen=mv.before||(ply>0?positionAfterPly(history,ply-1):new Chess()).fen();
   const after=new Chess(fen); try{ if(!after.move({from:mv.from,to:mv.to,promotion:mv.promotion||undefined})) return null; }catch{ return null; }
   const replyLine=(after.isCheckmate()||!after.moves().length)?[]:await engineLine(Chess,after.fen(),askEngine);
   const me=fen.split(' ')[1]; const wb=a.whiteChanceBest??a.whiteChanceBefore??50, wa=a.whiteChanceAfter??50; const prev=history[ply-1];
   const good=diagnoseGood(Chess,{fenBefore:fen,played:{from:mv.from,to:mv.to,promotion:mv.promotion||null},ply,classification:a.classification,moverChanceBest:me==='w'?wb:100-wb,moverChanceAfter:me==='w'?wa:100-wa,afterScore:a.afterScore,moverSecondBestChance:a.moverSecondBestChance??null,sacrificed:a.sacrifice?.material??null,replyLine,previous:prev?{to:prev.to,captured:prev.captured||null}:null});
   const r=good?{good,replyLine,afterFen:after.fen(),playedUci:mv.from+mv.to+(mv.promotion||'')}:null; cache.set(key,r); return r;
 }
 // The player's side in this review, and his moves the engine rated strong enough to look at for the good-move words.
 function reviewSide(){ return identity.side==='white'?'w':identity.side==='black'?'b':undefined; }
 function goodPlies(){ const side=reviewSide(); return (analysis?.moves||[]).map((_,i)=>i).filter(i=>{ const mv=history[i]; const fen=mv?.before||''; return mv&&(fen.split(' ')[1]||mv.color)===side&&goodCandidate(Chess,fen||(i>0?positionAfterPly(history,i-1):new Chess()).fen(),mv,analysis.moves[i]?.classification); }); }
 async function scanGoodMoves(){
   const run=++goodScanRun.current; const plies=goodPlies(); const items={};
   setGoodScan({loading:true,done:0,total:plies.length,items:{}});
   for(let k=0;k<plies.length;k++){ let g=null; try{ g=await coachGood(plies[k]); }catch{} if(run!==goodScanRun.current) return null; if(g&&g.good.notable) items[plies[k]]=g.good; setGoodScan({loading:true,done:k+1,total:plies.length,items:{...items}}); }
   setGoodScan({loading:false,done:plies.length,total:plies.length,items}); return items;
 }
 // The game summary: every mistake of the player's side diagnosed, every strong move looked at, then the three best and the three biggest mistakes.
 async function openCoachSummary(){
   const run=++coachSummaryRun.current; const side=reviewSide();
   const plies=(analysis?.moves||[]).map((_,i)=>i).filter(i=>MISTAKE_CLASSES.includes(analysis.moves[i]?.classification)&&((history[i]?.before||'').split(' ')[1]||history[i]?.color)===side);
   const good=goodPlies(); const total=plies.length+good.length;
   setCoachSummary({loading:true,done:0,total,error:'',summary:null});
   const items=[]; const goods=[];
   try{
     for(let k=0;k<plies.length;k++){ const d=await coachDiagnose(plies[k]); if(run!==coachSummaryRun.current) return; if(d) items.push({ply:plies[k],diagnosis:d.diag}); setCoachSummary({loading:true,done:k+1,total,error:'',summary:null}); }
     for(let k=0;k<good.length;k++){ const g=await coachGood(good[k]); if(run!==coachSummaryRun.current) return; if(g&&g.good.notable) goods.push({ply:good[k],diagnosis:g.good}); setCoachSummary({loading:true,done:plies.length+k+1,total,error:'',summary:null}); }
     const summary=summarizeGame(items);
     setCoachSummary({loading:false,done:total,total,error:'',summary,review:summarizeReview(goods,summary)});
   }catch{ if(run===coachSummaryRun.current) setCoachSummary({loading:false,done:0,total,error:'המנוע לא הצליח לעבור על המשחק. נסה שוב.',summary:null}); }
 }

 async function refreshSavedGames(){ if(!authUser)return; const r=await getJson('/api/sync'); if(r.ok&&r.data?.ok) setSavedGames(r.data.games||[]); }
 function saveGameToAccount(text,n,meta=null){ if(!authUser)return; const hd=(k)=>((String(text).match(new RegExp('\\['+k+' "([^"]*)"\\]'))||[])[1]||''); fetch('/api/sync',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({pgn:text,meta:{white:hd('White'),black:hd('Black'),result:hd('Result'),moves:n,source:'upload',...(meta||{})}})}).then(()=>refreshSavedGames()).catch(()=>{}); }
 async function openSavedGame(id){ const r=await getJson('/api/sync?game='+encodeURIComponent(id)); if(r.ok&&r.data?.game?.pgn){ setPage('review'); try{ const {hist,c}=makeBoardState(r.data.game.pgn); setPgn(r.data.game.pgn); setMoveClocks(reviewClocks(r.data.game.pgn,hist,dnaClockSeconds)); setActiveArchiveGame(null); setGame(c); setHistory(hist); setSelected(hist.length?0:-1); setAnalysis(null); setStatus('נטען משחק שמור.'); }catch{ setStatus('לא הצלחתי לטעון את המשחק השמור.'); } } }
 async function syncBotProgress(idx){ if(!authUser)return; const r=await getJson('/api/sync'); if(!r.ok||!r.data?.ok)return; const prog=r.data.progress&&typeof r.data.progress==='object'?r.data.progress:{}; prog.bot=Math.max(Number(prog.bot)||0,idx); await fetch('/api/sync',{method:'PUT',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({progress:prog})}).catch(()=>{}); }
 useEffect(()=>{
   const userId=authUser?.id;
   setSyncSettingsUserId(null);
   if(!userId)return;
   let cancelled=false;
   (async()=>{
     const r=await getJson('/api/sync');
     if(cancelled)return;
     if(!(r.ok&&r.data?.ok)){setAccountSyncStatus('error');return;}
     setSavedGames(r.data.games||[]);
     const previousOwner=localStorage.getItem(ACCOUNT_SYNC_OWNER_KEY);
     const mayImportLocal=!previousOwner||previousOwner===userId;
     const remoteProgress=r.data.progress||{};
     const localProgress=mayImportLocal?readLocalProgress():{};
     const mergedProgress=mergeProgress(localProgress,remoteProgress);
     writeLocalProgress(mergedProgress);
     const remoteBot=Math.max(0,Math.floor(Number(mergedProgress.bot)||0));
     if(!mayImportLocal){try{localStorage.setItem(BOT_PROGRESS_KEY,String(remoteBot));writeLocalProgress({...mergedProgress,bot:remoteBot});}catch{}setBotUnlockedIndexState(remoteBot);}
     if(remoteBot>getBotUnlockedIndex()){setBotUnlockedIndex(remoteBot);setBotUnlockedIndexState(remoteBot);}
     else if(getBotUnlockedIndex()>remoteBot&&mayImportLocal){mergedProgress.bot=getBotUnlockedIndex();fetch('/api/sync',{method:'PUT',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({progress:mergedProgress})}).catch(()=>{});}
     let localReviews={};try{localReviews=JSON.parse(localStorage.getItem('veyra_archive_reviews_v1')||'{}')||{};}catch{}
     const localState=mayImportLocal?{archiveReviews:localReviews,usernames:{chesscom:localStorage.getItem('chesscom_username')||'',lichess:localStorage.getItem('lichess_username')||''},language:getLang(),adaptiveOptIn:isAdaptiveOptedIn(),puzzleBestStreak:readPuzzleBest(),learningPath:readLearnProgress(),mistakeReview:readMistakeReview()}:{archiveReviews:{},usernames:{chesscom:'',lichess:''},language:r.data.appState?.language||getLang(),adaptiveOptIn:false};
     const merged=mergeAccountState(localState,r.data.appState||{});
     setArchiveReviews(merged.archiveReviews);
     try{localStorage.setItem('veyra_archive_reviews_v1',JSON.stringify(merged.archiveReviews));}catch{}
     setUsername(merged.usernames?.chesscom||'');
     setLichessUsername(merged.usernames?.lichess||'');
     try{localStorage.setItem('chesscom_username',merged.usernames?.chesscom||'');localStorage.setItem('lichess_username',merged.usernames?.lichess||'');}catch{}
     if(merged.language&&merged.language!==getLang())setLang(merged.language);
     if(typeof merged.adaptiveOptIn==='boolean'){setAdaptiveOptIn(merged.adaptiveOptIn);setAdaptiveOptInState(merged.adaptiveOptIn);}
     const mergedLearn=normalizeLearnProgress(merged.learningPath);setLearnProgress(mergedLearn);try{localStorage.setItem(LEARN_PROGRESS_KEY,JSON.stringify(mergedLearn));}catch{}
     const best=merged.puzzleBestStreak||0;if(best!==readPuzzleBest())writePuzzleBest(best);setPuzzleBest(best);
     setArchiveSource(merged.archive||null);
     if(merged.archive?.username&&!archiveGames.length)fetchArchiveGames(merged.archive.provider,merged.archive.username,100).then(res=>{if(cancelled||!res.games?.length)return;setArchiveProvider(merged.archive.provider);setArchiveGames(res.games);setArchiveLoadedProvider(merged.archive.provider);}).catch(()=>{});
     const mergedMistakes=normalizeMistakeReview(merged.mistakeReview);setMistakeReview(mergedMistakes);try{localStorage.setItem(MISTAKE_REVIEW_KEY,JSON.stringify(mergedMistakes));}catch{}
     try{localStorage.setItem(ACCOUNT_SYNC_OWNER_KEY,userId);}catch{}
     setSyncSettingsUserId(userId);
     setAccountSyncStatus('synced');
     if(!r.data.appState||JSON.stringify(r.data.appState)!==JSON.stringify(merged)){
       const saved=await fetch('/api/sync',{method:'PUT',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({appState:merged})});
       if(!cancelled)setAccountSyncStatus(saved.ok?'synced':'error');
     }
   })().catch(()=>{if(!cancelled)setAccountSyncStatus('error');});
   return()=>{cancelled=true;clearTimeout(accountSyncTimer.current);};
 },[authUser?.id,authSyncNonce]);
 useEffect(()=>{
   const onLanguage=(event)=>setAccountLanguage(event.detail==='en'?'en':'he');
   window.addEventListener('tabia-language-change',onLanguage);
   return()=>window.removeEventListener('tabia-language-change',onLanguage);
 },[]);
 useEffect(()=>{
   try{localStorage.setItem('chesscom_username',username);localStorage.setItem('lichess_username',lichessUsername);localStorage.setItem('veyra_archive_reviews_v1',JSON.stringify(archiveReviews));localStorage.setItem(LEARN_PROGRESS_KEY,JSON.stringify(learnProgress));localStorage.setItem(MISTAKE_REVIEW_KEY,JSON.stringify(mistakeReview));}catch{}
   if(!authUser?.id||syncSettingsUserId!==authUser.id)return;
   setAccountSyncStatus('saving');
   clearTimeout(accountSyncTimer.current);
   accountSyncTimer.current=setTimeout(async()=>{
     const appState={version:1,archiveReviews,usernames:{chesscom:username.trim().slice(0,100),lichess:lichessUsername.trim().slice(0,100)},archive:archiveSource||undefined,language:accountLanguage,puzzleBestStreak:puzzleBest||undefined,adaptiveOptIn,learningPath:learnProgress,...(mistakeReview.items.length?{mistakeReview}:{})};
     try{const result=await fetch('/api/sync',{method:'PUT',credentials:'same-origin',headers:{'content-type':'application/json'},body:JSON.stringify({appState})});setAccountSyncStatus(result.ok?'synced':'error');}catch{setAccountSyncStatus('error');}
   },700);
   return()=>clearTimeout(accountSyncTimer.current);
 },[authUser?.id,syncSettingsUserId,archiveReviews,username,lichessUsername,accountLanguage,adaptiveOptIn,learnProgress,archiveSource,puzzleBest,mistakeReview]);
 useEffect(()=>{const onBest=(event)=>setPuzzleBest(Number(event.detail)||0);window.addEventListener('veyra-puzzle-best',onBest);return()=>window.removeEventListener('veyra-puzzle-best',onBest);},[]);
 function loadPgnText(text){
   try{ const {hist,c}=makeBoardState(text); setPgn(text); setMoveClocks(reviewClocks(text,hist,dnaClockSeconds)); setActiveArchiveGame(null); setGame(c); setHistory(hist); setSelected(hist.length?0:-1); setAnalysis(null); setStatus(`נטען ${hist.length} מהלכים.`); saveGameToAccount(text,hist.length); return true; }
   catch(e){ setStatus('לא הצלחתי לקרוא את ה-PGN הזה.'); return false; }
 }
 async function loadPgn(){ loadPgnText(pgn); }

 async function analyze(){
   if(!history.length){setStatus('טען משחק לפני ניתוח.');return;}
   const token=++reviewRun.current;
   const current=()=>reviewRun.current===token;
   setReviewProgress({done:0,failed:false});
   setCoach(null);setExplainMode('normal');
   setAnalyzing(true); setStatus('מנתח...');
   const owner=authUser?.id;
   let results=null;
   if(owner && activeArchiveGame?.pgn){
     try{
       const fingerprint=await dnaFingerprint(activeArchiveGame.pgn);
       const query=new URLSearchParams({action:'games',fingerprints:fingerprint,engineVersion:DNA_ENGINE_VERSION,analysisVersion:String(DNA_ANALYSIS_SCHEMA_VERSION)});
       const response=await dnaRequest('/api/chess-dna?'+query,{timeoutMs:1500});
       if(response.ok)results=cachedReview(response.data?.games?.[0],fingerprint,history);
     }catch{ /* Local review works offline. */ }
     if(!current())return;
     if(dnaOwnerRef.current!==owner){setAnalyzing(false);return;}
   }
   try{
     if(!results){
       let openingSet=book;
       if(!openingSet?.size){
         const response=await fetch('/data/openings.json');
         if(!response.ok)throw Error('book');
         openingSet=new Set((await response.json()).map(x=>String(x.m||'').trim()).filter(Boolean));
       }
       results=await analyzeGameMoves(history,{Chess,analyzePosition,openingLines:openingSet,
         beforeMove:()=>{if(!current())throw Error('cancelled');},
         onMoveAnalyzed:(i,total)=>{
           if(!current())return;
           setReviewProgress({done:i+1,failed:false});
           setStatus(`מנתח ${i+1}/${total}`);
         }});
       if(!current())return;
     }
   }catch(e){
     if(!current())return;
     setReviewProgress(old=>({...old,failed:true}));setAnalyzing(false);
     const ply=(e as any)?.moveIndex;
     setStatus(Number.isInteger(ply)?`הניתוח נעצר במהלך ${ply+1}. לא התקבלה תוצאת מנוע מלאה.`:'טעינת נתוני הניתוח נכשלה. ניתן לנסות שוב.');
     return;
   }
   const summary=computeReviewSummary(results);
   setAnalysis({history,moves:results,summary});
   if(mistakeReviewEnabled&&activeArchiveGame?.id&&activeArchiveGame.playerColor)setMistakeReview(s=>addMistakes(s,mistakesFromGame(Chess,history,results,activeArchiveGame.playerColor,activeArchiveGame.id,localDateKey())));
   if(activeArchiveGame?.id&&activeArchiveGame.playerColor){
     try {
       const accuracy=Number(activeArchiveGame.playerColor==='black'?summary.blackAcc:summary.whiteAcc);
       if(Number.isFinite(accuracy)){
         const black=activeArchiveGame.playerColor==='black';const next={...archiveReviews,[activeArchiveGame.id]:{accuracy,reviewedAt:new Date().toISOString(),rating:Number(black?summary.blackRating:summary.whiteRating),opponentRating:Number(black?summary.whiteRating:summary.blackRating)}};
         localStorage.setItem('veyra_archive_reviews_v1',JSON.stringify(next));
         setArchiveReviews(next);
         if(authUser?.id){
           setAccountSyncStatus('saving');
           fetch('/api/sync',{
             method:'PUT',
             credentials:'same-origin',
             headers:{'content-type':'application/json'},
             body:JSON.stringify({appState:{
               version:1,
               archiveReviews:next,
               usernames:{chesscom:username.trim().slice(0,100),lichess:lichessUsername.trim().slice(0,100)},
               language:accountLanguage,
               adaptiveOptIn
             }})
           }).then(r=>setAccountSyncStatus(r.ok?'synced':'error')).catch(()=>setAccountSyncStatus('error'));
         }
       }
     } catch {}
   }
   setAnalyzing(false); setStatus('הניתוח הסתיים.'); setSelected(0); postJson('/api/auth',{action:'training',eventType:'game_review',payload:{moveCount:results.length,summary,source:'review'}}).catch(()=>{});
   if(isAdaptiveOptedIn()){const counts={};for(const row of results){const key=row.classification||'unknown';counts[key]=(counts[key]||0)+1;}for(const [key,count] of Object.entries(counts)){adaptiveSignal({principle:key==='blunder'?'calculation':key==='inaccuracy'?'piece_activity':'unknown',phase:'review',severity:Math.min(1000,Number(count)*25)});}}
 }
 async function analyzePosition(fen,afterFen,mover,cachedBefore=undefined,alternatives=undefined){
   const worker=await getEngineWorker();
   return new Promise((resolve,reject)=>{ const id=Math.random().toString(36).slice(2); let done=false; const finish=(fn,value)=>{if(done)return;done=true;worker.removeEventListener('message',handler);clearTimeout(timer);fn(value);}; const handler=(e)=>{ if(e.data?.id!==id)return; if(e.data.error)finish(reject,new Error(e.data.error)); else finish(resolve,e.data.result); }; const timer=setTimeout(()=>finish(reject,new Error('analysis timeout')),9000); worker.addEventListener('message',handler); worker.postMessage({id,fen,afterFen,mover:{from:mover.from,to:mover.to,promotion:mover.promotion||null},cachedBefore,alternatives}); });
 }
 const workerRef=useRef(null);
 useEffect(()=>()=>{workerRef.current?.then(w=>w.terminate(),()=>{});workerRef.current=null;},[]);
 function getEngineWorker(){
   if(workerRef.current)return workerRef.current;
   workerRef.current=new Promise((resolve,reject)=>{
     const w=new Worker('/engine-worker.js');let settled=false;
     const cleanup=()=>{w.removeEventListener('message',onReady);w.removeEventListener('error',onError);clearTimeout(bootTimer);};
     const fail=error=>{if(settled)return;settled=true;cleanup();w.terminate();workerRef.current=null;reject(error);};
     const onReady=e=>{if(e.data==='ready'){if(settled)return;settled=true;cleanup();resolve(w);}else if(e.data?.type==='boot-error')fail(new Error(e.data.error||'Engine boot failed'));};
     const onError=()=>fail(new Error('Engine worker failed during initialization.'));
     const bootTimer=setTimeout(()=>fail(new Error('Engine initialization timed out. Try again.')),10000);
     w.addEventListener('message',onReady);w.addEventListener('error',onError);
   });
   return workerRef.current;
 }


 async function fetchArchive(){
   const currentUsername=archiveProvider==='chesscom'?username.trim():lichessUsername.trim();
   if(!currentUsername){setArchiveError('הכנס שם משתמש לפני טעינת המשחקים.');setArchiveWarning('');return;}
   setArchiveLoading(true);setArchiveError('');setArchiveWarning('');
   try{
     const result=await fetchArchiveGames(archiveProvider,currentUsername,100);
     if(currentScope.current!==dailyScope)return;
     setArchiveGames(result.games||[]);
     saveArchiveCache(authUser?.id||'guest',archiveProvider,currentUsername,result.games||[]);
     if(result.games?.length)setArchiveSource({provider:archiveProvider,username:currentUsername});
     setArchiveWarning(result.warning||'');
     setArchiveLoadedProvider(archiveProvider);
     try{localStorage.setItem('veyra_archive_provider_v1',archiveProvider);localStorage.setItem(archiveProvider==='chesscom'?'chesscom_username':'lichess_username',currentUsername);}catch{}
     if(!result.games?.length)setArchiveError('לא נמצאו משחקים ציבוריים בחשבון הזה.');
     void runDailyReview({games:result.games||[],warning:result.warning||''});
   }catch(error){
     setArchiveGames([]);
     setArchiveError(String(error?.message||'טעינת המשחקים נכשלה. אפשר לנסות שוב.'));
   }finally{setArchiveLoading(false);}
 }

  function readDailyReviewRecord(owner:string,provider:string,usernameValue:string,date:string){
    try{
      const saved=JSON.parse(localStorage.getItem('veyra_daily_review_v1')||'null');
      if(saved?.version===1&&Array.isArray(saved.games)&&(!saved.otherGames||Array.isArray(saved.otherGames))&&saved.owner===owner&&saved.provider===provider&&saved.username===String(usernameValue||'').trim().toLowerCase()&&saved.date===date)return saved;
    }catch{}
    return null;
  }
  function persistDailyReviewRecord(report:any){
    try{report.persisted=true;localStorage.setItem('veyra_daily_review_v1',JSON.stringify(report));return true;}
    catch{report.persisted=false;report.storageWarning=true;return false;}
  }
  async function runDailyReview(options:{force?:boolean;games?:any[];warning?:string}={}){
    const owner=authUser?.id||'guest';
    const provider=archiveProvider;
    const currentUsername=(provider==='chesscom'?username:lichessUsername).trim();
    if(currentScope.current!==dailyScope || dailyReviewRunRef.current===dailyScope)return null;
    const yesterday=dailyDate;
    if(!currentUsername){setDailyReview({status:'needs-profile',date:yesterday,games:[]});return null;}
    const key=[owner,provider,currentUsername.toLowerCase(),yesterday].join('|');
    const saved=dailyReview?.key===key && dailyReview.status!=='running' ? dailyReview : readDailyReviewRecord(owner,provider,currentUsername,yesterday);
    if(!options.force && saved && !options.games){setDailyReview(saved);return saved;}
    const reusable=[...(saved?.games||[]),...(saved?.otherGames||[])];
    dailyReviewRunRef.current=dailyScope;
    const base={version:1,key,owner,provider,username:currentUsername.toLowerCase(),date:yesterday,createdAt:new Date().toISOString(),maxGames:DAILY_REVIEW_MAX_GAMES};
    setDailyReview({...base,status:'running',games:[],progress:{done:0,total:0,game:'',move:0,totalMoves:0}});
    try{
      let loadedGames=Array.isArray(options.games)?options.games:null;
      let sourceWarning=String(options.warning||'');
      if(!loadedGames){
        const fetched=await fetchArchiveGames(provider,currentUsername,100);
        loadedGames=fetched.games||[];
        sourceWarning=fetched.warning||'';
        if(currentScope.current!==dailyScope)return null;
        setArchiveGames(loadedGames);
        saveArchiveCache(owner,provider,currentUsername,loadedGames);
        setArchiveLoadedProvider(provider);
        setArchiveWarning(sourceWarning);
        if(loadedGames.length)setArchiveSource({provider,username:currentUsername});
      }
      if(currentScope.current!==dailyScope)return null;
      const yesterdayGames=uniqueDailyGames(selectYesterdayGames(loadedGames,yesterday));
      const {eligible:candidates,unknownSide,tooShort:shortGames}=classifyDailyCandidates(yesterdayGames);
      if(!candidates.length){
        const emptyStatus=unknownSide.length?'identity-unavailable':shortGames.length?'no-eligible-games':'empty';
        const emptyReport={...base,status:emptyStatus,games:[],totalYesterday:yesterdayGames.length,totalCandidates:0,analyzedCount:0,failedCount:0,skippedUnknownSide:unknownSide.length,skippedShortGames:shortGames.length,truncated:false,warning:sourceWarning,progress:{done:0,total:0,game:'',move:0,totalMoves:0}};
        persistDailyReviewRecord(emptyReport);setDailyReview(emptyReport);return emptyReport;
      }
      const truncated=candidates.length>DAILY_REVIEW_MAX_GAMES;
      const limited=dailyBatch(candidates);
      const prepared=authUser?.id && !options.force
        ? await prepareDailyCache(limited,reusable,dnaFingerprint,dnaRequest,()=>currentScope.current===dailyScope)
        : new Map();
      if(currentScope.current!==dailyScope)return null;
      let openings:any[]=[];
      try{const response=await fetch('/data/openings.json');if(response.ok)openings=await response.json();}catch{}
      const openingSet=new Set<string>(openings.map(x=>String(x.m||'').trim()).filter(Boolean));
      const analysed:any[]=[];
      const failures:any[]=[];
      for(let i=0;i<limited.length;i++){
        if(currentScope.current!==dailyScope)return null;
        const gameRecord=limited[i];
        const existing=reusable.find(g=>g.id===gameRecord.id && g.pgn===gameRecord.pgn &&
          g.playerColor===gameRecord.playerColor && g.moves?.length && g.summary);
        if(existing){analysed.push(existing);continue;}
        const gameLabel=String(gameRecord.opponent||'יריב לא ידוע');
        setDailyReview((previous:any)=>previous?.key===key?{...previous,progress:{done:i,total:limited.length,game:gameLabel,move:0,totalMoves:0}}:previous);
        try{
          const parsed=makeBoardState(gameRecord.pgn);
          if(!parsed.hist.length)throw new Error('המשחק לא מכיל מסעים לניתוח.');
          const hit=prepared.get(gameRecord);
          const rows=(hit && cachedReview(hit.row,hit.key,parsed.hist)) || await analyzeGameMoves(parsed.hist,{
            Chess,analyzePosition,openingLines:openingSet,
            beforeMove:()=>{if(currentScope.current!==dailyScope)throw Error('Daily profile changed');},
            onMoveAnalyzed:(ply,total)=>{if(currentScope.current===dailyScope)setDailyReview((previous:any)=>previous?.key===key?{...previous,progress:{done:i,total:limited.length,game:gameLabel,move:ply+1,totalMoves:total}}:previous);}
          });
          const summary=computeReviewSummary(rows);
          const ownMoves=rows.filter((row:any)=>row.index%2===(gameRecord.playerColor==='white'?0:1));
          if(!ownMoves.length)throw new Error('לא נמצאו מסעים של הצד שלך.');
          const accuracy=Number(gameRecord.playerColor==='black'?summary.blackAcc:summary.whiteAcc);
          if(!Number.isFinite(accuracy))throw new Error('לא התקבל ציון Accuracy תקין.');
          const classificationCounts:any={};
          for(const row of ownMoves){const label=String(row.classification||'unknown');classificationCounts[label]=(classificationCounts[label]||0)+1;}
          const seriousErrors=(classificationCounts.blunder||0)*3+(classificationCounts.mistake||0)*2+(classificationCounts.miss||0)*2+(classificationCounts.inaccuracy||0);
          const moments=decisiveMoments(Chess,parsed.hist,rows,6).filter((moment:any)=>moment.mover===gameRecord.playerColor).slice(0,3);
          const rating=Number(gameRecord.playerColor==='black'?summary.blackRating:summary.whiteRating);
          analysed.push({
            id:gameRecord.id,source:gameRecord.source,date:gameRecord.date,playedAt:gameRecord.playedAt,pgn:gameRecord.pgn,
            result:gameRecord.result,playerColor:gameRecord.playerColor,opponent:gameRecord.opponent,opponentRating:gameRecord.opponentRating,
            userRating:gameRecord.userRating,timeClass:gameRecord.timeClass,timeControlLabel:gameRecord.timeControlLabel,
            opening:gameRecord.opening,moveCount:Number(gameRecord.moveCount)||Math.ceil(parsed.hist.length/2),url:gameRecord.url,
            accuracy,rating,seriousErrors,ownMoves:ownMoves.length,classificationCounts,decisiveMoments:moments,summary,moves:rows
          });
        }catch(error:any){
          failures.push({id:gameRecord.id,opponent:gameLabel,error:String(error?.message||error||'analysis failed').slice(0,220)});
        }
        setDailyReview((previous:any)=>previous?.key===key?{...previous,progress:{done:i+1,total:limited.length,game:gameLabel,move:0,totalMoves:0}}:previous);
      }
      if(currentScope.current!==dailyScope)return null;
      const ranked=rankDailyGames(analysed);
      const selectedGames=ranked.slice(0,3);
      const partial=truncated||failures.length>0||unknownSide.length>0||shortGames.length>0||Boolean(sourceWarning);
      const report:any={
        ...base,status:analysed.length===0?(failures.length?'error':'identity-unavailable'):partial?'partial':'complete',
        games:selectedGames,otherGames:ranked.slice(3),totalYesterday:yesterdayGames.length,totalCandidates:candidates.length,analyzedCount:analysed.length,
        failedCount:failures.length,skippedUnknownSide:unknownSide.length,skippedShortGames:shortGames.length,truncated,warning:sourceWarning,failures,
        progress:{done:limited.length,total:limited.length,game:'',move:0,totalMoves:0},complete:!partial&&analysed.length>0
      };
      persistDailyReviewRecord(report);
      setDailyReview(report);
      if(analysed.length){
        const reviewedAt=report.createdAt;
        const nextReviews={...archiveReviews};
        for(const item of analysed)nextReviews[item.id]={accuracy:item.accuracy,reviewedAt,rating:item.rating,opponentRating:item.opponentRating};
        try{localStorage.setItem('veyra_archive_reviews_v1',JSON.stringify(nextReviews));setArchiveReviews(nextReviews);}catch{}
      }
      return report;
    }catch(error:any){
      if(currentScope.current!==dailyScope)return null;
      const report:any={...base,status:'error',games:[],totalYesterday:0,totalCandidates:0,analyzedCount:0,failedCount:1,skippedUnknownSide:0,skippedShortGames:0,warning:'',error:String(error?.message||error||'daily review failed').slice(0,240),progress:{done:0,total:0,game:'',move:0,totalMoves:0}};
      persistDailyReviewRecord(report);setDailyReview(report);return report;
    }finally{
      if(dailyReviewRunRef.current===dailyScope)dailyReviewRunRef.current=null;
    }
  }
  function openDailyReviewGame(entry:any,ply=0){
    try{
      if(!entry?.pgn||!Array.isArray(entry.moves)||!entry.summary)throw new Error('הניתוח השמור חסר.');
      const parsed=makeBoardState(entry.pgn);
      if(!parsed.hist.length)throw new Error('המשחק לא מכיל מסעים.');
      setPgn(entry.pgn);setMoveClocks(reviewClocks(entry.pgn,parsed.hist,dnaClockSeconds));
      setActiveArchiveGame({id:entry.id,playerColor:entry.playerColor,result:entry.result,source:entry.source,opponent:entry.opponent,url:entry.url,date:entry.date});
      setGame(parsed.c);setHistory(parsed.hist);setPlayerSide(entry.playerColor);setSummaryOpen(false);setSelected(ply);setAnalysis({history:parsed.hist,moves:entry.moves,summary:entry.summary});
      setStatus('סקירת האתמול נטענה. אפשר לעבור בין המסעים ולבדוק את הציונים.');setPage('review');
    }catch(error:any){setStatus('לא הצלחתי לטעון את סקירת האתמול: '+String(error?.message||error));}
  }

  useEffect(()=>{
    if(authStage!=='app'||!['home','archive'].includes(page))return;
    if(page==='home'&&!authUser?.id)return;
    const currentUsername=(archiveProvider==='chesscom'?username:lichessUsername).trim();
    if(!currentUsername&&archiveProvider==='chesscom'&&lichessUsername.trim()){setArchiveProvider('lichess');return;}
    if(!currentUsername&&archiveProvider==='lichess'&&username.trim()){setArchiveProvider('chesscom');return;}
    if(!currentUsername)return;
    if(page==='home')void runDailyReview();
    else {
      const cached=readDailyReviewRecord(dailyScope.owner,archiveProvider,currentUsername,dailyDate);
      if(dailyReviewRunRef.current===dailyScope)return;
      if(cached)setDailyReview(cached);
      else {
        const games=loadArchiveCache(dailyScope.owner,archiveProvider,currentUsername);
        if(games.length)void runDailyReview({games});
      }
    }
  },[authStage,dailyScope,page]);

 async function dnaFingerprint(pgnText){
   if(!window.crypto?.subtle)throw new Error('הדפדפן לא תומך בחישוב טביעת אצבע מאובטחת ל-PGN.');
   const normalized=normalizePgnForDnaFingerprint(pgnText);
   const digest=await window.crypto.subtle.digest('SHA-256',new TextEncoder().encode(normalized));
   return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
 }
 async function openStatsPage(){
   const requestId=++dnaLoadRequestRef.current;
   setPage('stats');setDnaReport(null);setDnaError('');setDnaStatus('');setStatsLoading(false);
   const ownerId=authUser?.id;
   if(!ownerId){setDnaError('צריך להתחבר לחשבון כדי לטעון סטטיסטיקות שמורות.');return;}
   setStatsLoading(true);setDnaStatus('טוען סטטיסטיקות שמורות מהחשבון...');
   const response=await dnaRequest('/api/chess-dna?action=latest',{timeoutMs:15000});
   if(dnaOwnerRef.current!==ownerId||dnaLoadRequestRef.current!==requestId)return;
   setStatsLoading(false);setDnaStatus('');
   if(response.ok&&response.data?.report?.report_json){
     setDnaReport(response.data.report.report_json);
     setDnaStatus('הסטטיסטיקות מחושבות מדוח DNA שמור. לא בוצע ניתוח מנוע נוסף.');
   }else if(response.status===401){
     setDnaReport(null);setDnaError('צריך להתחבר מחדש כדי לטעון סטטיסטיקות שמורות.');
   }else if(!response.ok){
     setDnaError('לא הצלחתי לטעון את הסטטיסטיקות השמורות. אפשר לנסות שוב.');
   }else{
     setDnaReport(null);setDnaStatus('עדיין אין דוח DNA שמור בחשבון. צרו דוח DNA כדי להתחיל.');
   }
 }
 async function openDnaPage(){
   if(dnaRunLockRef.current){setPage('dna');return;}
   const requestId=++dnaLoadRequestRef.current;
   setPage('dna');setDnaError('');setDnaStatus('');setStatsLoading(false);
   const ownerId=authUser?.id;
   if(!ownerId)return;
   const response=await dnaRequest('/api/chess-dna?action=latest',{timeoutMs:15000});
   if(dnaOwnerRef.current!==ownerId||dnaLoadRequestRef.current!==requestId)return;
   if(response.ok&&response.data?.report?.report_json){
     setDnaReport(response.data.report.report_json);
     setDnaStatus('נטען הדוח השמור האחרון מהשרת.');
   }else if(response.status===401){
     setDnaError('צריך להתחבר לחשבון כדי לטעון דוח DNA שמור.');
   }else if(!response.ok){
     setDnaError('לא הצלחתי לטעון את הדוח השמור. אפשר לנסות שוב.');
   }
 }
 async function runDnaReview(){
   if(!authUser?.id){setDnaError('צריך להתחבר לחשבון כדי לשמור ניתוחים ודוח DNA.');return;}
   if(dnaRunLockRef.current)return;
   dnaLoadRequestRef.current++;
   setStatsLoading(false);
   dnaRunLockRef.current=true;
   const runOwnerId=authUser.id;
   let confirmedGames=0;let totalGames=0;let completedGames=0;let reusedCount=0;let analyzedCount=0;let reportSaved=false;
   dnaCancelRef.current=false;
   setDnaRunning(true);setDnaError('');setDnaProgress({done:0,total:0});setDnaStatus('טוען משחקים ומכין את בחירת המשחקים...');
   try{
     const assertSameDnaOwner=()=>{if(dnaCancelRef.current)throw new Error('הניתוח בוטל. משחקים שכבר נשמרו יישארו זמינים לניסיון הבא; דוח חלקי לא נשמר.');if(dnaOwnerRef.current!==runOwnerId)throw new Error('החשבון השתנה במהלך הניתוח. התהליך נעצר כדי למנוע ערבוב נתונים בין חשבונות.');};
     assertSameDnaOwner();
     const currentUsername=archiveProvider==='chesscom'?username.trim():lichessUsername.trim();
     if(!currentUsername)throw new Error('הכנס שם משתמש של Chess.com או Lichess לפני יצירת הדוח.');
     const normCounts=normalizeDnaCustomCounts(dnaCustomCounts);
     if(!normCounts.valid)throw new Error('בחר לפחות משחק אחד לסריקה (Bullet / Blitz / Rapid).');
     const fetchLimit=computeEarlyStopFetchLimit(normCounts.counts);
     const fetched=await fetchArchiveGames(archiveProvider,currentUsername,fetchLimit,{...normCounts.counts,bufferPerClass:6});
     assertSameDnaOwner();
     const sourceGames=fetched.games||[];
     if(fetched.warning)setDnaStatus(fetched.warning);
     const eligible = new Map();
     for (const g of sourceGames) if (g.source !== 'demo' && g.playerColorKnown!==false && courseGameSplit(g) === 'train') eligible.set(stableCourseGameId(g),g);
     const selection=selectLatestDnaGames(Array.from(eligible.values()),normCounts.counts);
     const chosen=[...selection.selected.bullet,...selection.selected.blitz,...selection.selected.rapid];
     totalGames=chosen.length;
     setDnaProgress({done:0,total:chosen.length});
     if(!chosen.length)throw new Error('לא נמצאו משחקים עם סוג זמן אמין מסוג Bullet, Blitz או Rapid. בדוק ששם המשתמש נכון ושנתוני המשחקים כוללים סוג זמן.');
     // Parallel load of openings.json + SHA-256 game fingerprints
     const [openings,fingerprints]=await Promise.all([
       fetch('/data/openings.json').then(r=>r.ok?r.json():[]).catch(()=>[]),
       Promise.all(chosen.map(game=>dnaFingerprint(game.pgn))),
     ]);
     const identified:any[]=chosen.map((game:any,idx:number)=>({...game,fingerprint:fingerprints[idx]}));
     const openingSet=new Set((Array.isArray(openings)?openings:[]).map(row=>String(row.m||'').trim()).filter(Boolean));
     // Batched cache lookups (40 fingerprints per request instead of 5)
     const cached=new Map<string,any>();
     for(const batch of batchItems(identified,40)){
       assertSameDnaOwner();
       const fingerprintList=batch.map(game=>game.fingerprint).join(',');
       const cacheUrl='/api/chess-dna?action=games&fingerprints='+encodeURIComponent(fingerprintList)+'&engineVersion='+encodeURIComponent(DNA_ENGINE_VERSION)+'&analysisVersion='+DNA_ANALYSIS_SCHEMA_VERSION;
       const cacheResponse=await dnaRequest(cacheUrl,{timeoutMs:20000});
       assertSameDnaOwner();
       if(!cacheResponse.ok||!Array.isArray(cacheResponse.data?.games))throw new Error(cacheResponse.status===401?'צריך להתחבר מחדש כדי לטעון ניתוחים שמורים.':'לא הצלחתי לבדוק ניתוחים שמורים בשרת; לא אסמן ניתוח מקומי כאילו נשמר.');
       for(const row of cacheResponse.data.games){
         const item=batch.find(g=>g.fingerprint===row?.fingerprint);
         if(!item)continue;
         const moves=cachedReview(row,item.fingerprint,makeBoardState(item.pgn).hist);
         if(moves)cached.set(item.fingerprint,{...row.game_json,analysis:{moves,summary:computeReviewSummary(moves)}});
       }
     }
     const scanMistakes:any[]=[];
     const fastOut=await executeFastDnaScan({identified,cached,openingSet,Chess,makeBoardState,parseGameClocks:(pgn,moves)=>{const clockTags=extractClockTags(pgn),parsedClockSeconds=clockTags.map(dnaClockSeconds);return clockTags.length===moves.length&&parsedClockSeconds.every(v=>v!==null)?parsedClockSeconds:[];},buildSaveGamePayload:(ar,analysis)=>({action:'save-game',fingerprint:ar.fingerprint,pgn:ar.pgn,game:{date:ar.date,timeClass:ar.timeClass,playerColor:ar.playerColor,source:ar.source,analysis}}),analyzeGameMoves,computeReviewSummary,ReviewAnalysisError,
       dnaRequest:async (url,opts)=>{
         const response=await dnaRequest(url,opts);
         return {...response,ok:confirmedDnaSave(response)};
       },
       onSaved:n=>{confirmedGames=n;},onGameReady:(h,mv,ar)=>{if(mistakeReviewEnabled)try{scanMistakes.push(...mistakesFromGame(Chess,h,mv,ar.playerColor,ar.fingerprint,localDateKey()));}catch{}},assertSameOwner:assertSameDnaOwner,setStatus:setDnaStatus,setProgress:p=>{completedGames=p.done;setDnaProgress(p);},onPoolCreated:(p)=>{dnaPoolRef.current=p;}});
     const {analyzed}=fastOut; reusedCount=fastOut.reusedCount; analyzedCount=fastOut.analyzedCount; completedGames=fastOut.completedGames;

     const report = buildSavedDnaReport(analyzed, selection, cached, {provider:archiveProvider, username:currentUsername, warning:fetched.warning || ''});
     assertSameDnaOwner();
     const reportId=window.crypto.randomUUID();
     const saveReport=await dnaRequest('/api/chess-dna',{method:'POST',timeoutMs:30000,body:{action:'save-report',reportId,report}});
     assertSameDnaOwner();
     if(!confirmedDnaSave(saveReport,reportId)){
       setDnaError('הניתוח הושלם, אך שמירת דוח הסיכום בשרת נכשלה — הדוח לא יסומן כהושלם ואינו נחשב לדוח שמור.');
       setDnaStatus(`עובדו ${completedGames}/${totalGames} · אושרו ${confirmedGames} משחקים. שמירת הסיכום לא אושרה. הדוח הקודם נשמר בתצוגה אם היה זמין.`);
       return;
     }
     reportSaved=true;
     setDnaReport(report);
     if(scanMistakes.length)setMistakeReview(s=>addMistakes(s,scanMistakes));
     assertSameDnaOwner();
     let courseUpdated=true;
     try {
       updateEvolutionState(prev => recordCourseScan(prev, analyzed, Chess,{username:currentUsername,engine:DNA_ENGINE_VERSION,schema:DNA_ANALYSIS_SCHEMA_VERSION}));
     } catch (courseError) {
       courseUpdated=false;
       console.error('Veyra DNA course-state update failed:', courseError);
       setDnaError('דוח ה-DNA נשמר, אבל עדכון הקורס האישי נכשל. הדוח עצמו נשאר שמור.');
     }
     const botNote=courseUpdated?' · הקורסים האישיים עודכנו.':' · הקורס האישי לא עודכן; הדוח נשמר.';
     const savedNote=`עובדו ${completedGames}/${totalGames} · אושרו ${confirmedGames} · נכשלו 0. `+'הדוח נשמר בשרת. ניתוחי המשחקים שנשמרו יתאימו לשימוש חוזר רק אם ה-PGN, גרסת המנוע וגרסת הניתוח זהים.'+botNote;
     setDnaStatus(savedNote);
     if(dnaOwnerRef.current===runOwnerId){const puzzleOutcome=await startPuzzlesAfterDna();if(dnaOwnerRef.current===runOwnerId)setDnaStatus(savedNote+dnaPuzzleStatus(puzzleOutcome));}
   }catch(error){
     if(dnaOwnerRef.current!==runOwnerId)return;
     const detail=String(error?.message||error||'שגיאה לא ידועה');
     if(reportSaved){
       setDnaError('דוח ה-DNA נשמר, אבל שלב המשך נכשל: '+detail);
       setDnaStatus('דוח ה-DNA נשמר בשרת. '+completedGames+' מתוך '+totalGames+' משחקים עובדו בהצלחה.');
     }else{
       setDnaError(detail);
       setDnaStatus('הדוח לא הושלם. '+completedGames+' מתוך '+totalGames+' משחקים עובדו. אושרו '+confirmedGames+' משחקים. נותרו ללא אישור '+(totalGames-confirmedGames)+'. בניסיון חוזר ייבדקו השמירות הקודמות.');
     }
   }finally{dnaRunLockRef.current=false;setDnaRunning(false);}
 }

 function importGame(g){
   if(!g?.pgn){setStatus('למשחק הזה אין PGN זמין.');setArchiveError('המשחק שנבחר לא מכיל PGN תקין.');return;}
   const loaded=loadPgnText(g.pgn);
   if(!loaded){setArchiveError('לא הצלחתי לטעון את המשחק שנבחר ללוח. נסה שוב או בחר משחק אחר.');return;}
   setActiveArchiveGame(g?.id?{id:g.id,pgn:g.pgn,playerColor:g.playerColorKnown===false?null:g.playerColor,result:g.result,source:g.source,opponent:g.opponent,url:g.url,date:g.date}:null);
   setPage('review');
 }
 async function adminLogin(){const r=await postJson('/api/admin-auth',{password:adminPassword});if(r.ok&&r.data?.authenticated){setIsAdmin(true);setAdminEmail(r.data.email||'');setAdminPassword('');setStatus('נכנסת כאדמין.');setPage('admin');return;}setStatus(r.data?.error==='admin_auth_not_configured'?'Admin עדיין לא מחובר לשרת. צריך להגדיר את משתני ה-Admin ב-Netlify.':'סיסמת Admin שגויה.');}
 async function adminLogout(){await fetch('/api/admin-auth',{method:'DELETE',credentials:'same-origin'}).catch(()=>{});setIsAdmin(false);setAdminEmail('');setPage('review');}
 async function openAdminStats(){const r=await getJson('/api/admin-stats');setAdminStats(r.data||null);await loadAccessRequests();}
 async function loadAccessRequests(){const r=await getJson('/api/admin-access');setAccessRequests(r.ok&&Array.isArray(r.data?.requests)?r.data.requests:[]);}
 async function approveAccess(id:string){const r=await postJson('/api/admin-access',{id,decision:'approve'});if(r.ok&&r.data?.code){setIssuedCodes(prev=>({...prev,[id]:{code:r.data.code,expiresAt:r.data.expiresAt}}));await loadAccessRequests();setStatus(`הבקשה אושרה. הקוד נוצר בצד השרת: ${r.data.code}`);return;}setStatus('אישור בקשת הגישה נכשל.');}
 async function dismissAccessRequest(id:string){const r=await postJson('/api/admin-access',{id,decision:'reject'});if(r.ok&&r.data?.decision==='reject'){setAccessRequests(prev=>prev.filter(x=>x.id!==id));setIssuedCodes(prev=>{const next={...prev};delete next[id];return next;});setStatus('בקשת הגישה נדחתה.');return;}setStatus('דחיית בקשת הגישה נכשלה.');}
 async function saveAdminBot(){if(!adminBotSlug||!adminBotDraft)return;const r=await postJson('/api/admin-bots',{slug:adminBotSlug,payload:adminBotDraft});if(r.ok){setStatus('השינויים נשמרו בשרת.');const rr=await getJson('/api/bots');if(rr.ok&&Array.isArray(rr.data?.bots))setBots(rr.data.bots);}else setStatus(r.data?.error==='storage_not_configured'?'אחסון אדמין עדיין לא מחובר.':'שמירת השינויים נכשלה.');}
 function selectAdminBot(b){if(b)setAdminBotSlug(b.slug||'');if(b)setAdminBotDraft({...b});}
 function recordBotWin(botIndex){if(!Number.isInteger(botIndex)||botIndex<0||botIndex>botUnlockedIndex)return;const next=Math.max(botUnlockedIndex,Math.min(bots.length-1,botIndex+1));if(next>botUnlockedIndex){setBotUnlockedIndex(next);setBotUnlockedIndexState(next);syncBotProgress(next);setStatus(`נפתח הבוט הבא: ${bots[next]?.name||'הבוט הבא'} 🎉`);return bots[next]?.name||'הבוט הבא';}return null;}
 function toggleAdaptive(v){setAdaptiveOptIn(v);setAdaptiveOptInState(v);setStatus(v?'שיפור המערכת הופעל. נשמרים סיגנלים מצטברים בלבד.':'שיפור המערכת כבוי.');}


 const drills=React.useMemo(()=>analyzing?[]:instantDrills(Chess,history,analysis,identity.side||'',localDateKey()),
   [analysis,history,identity.side,analyzing]);
 useEffect(()=>setPracticing(false),[analysis,history,identity.side,page]);
 const currentMove=history[selected];
 const currentA=analysis?.moves?.[selected];
 const finalPosition=currentMove&&selected===history.length-1;
 const outcome=finalPosition?identity:null;
 const headers=game.getHeaders();
 const opponent=identity.side?(activeArchiveGame?.playerColor&&activeArchiveGame.opponent||(identity.side==='white'?headers.Black:headers.White)):'';
 const profile=page==='review'&&(activeArchiveGame?.source==='chesscom'||/^https?:\/\/(www\.)?chess\.com(\/|$)/i.test(headers.Site||'')||headers.Site==='Chess.com')&&/^[a-z0-9_-]{2,50}$/i.test(opponent||'')?opponent:'';
 const [avatar,setAvatar]=useState(null);
 useEffect(()=>{
   if(!profile)return;
   const ctrl=new AbortController();
   fetch('https://api.chess.com/pub/player/'+profile,{signal:ctrl.signal,credentials:'omit',referrerPolicy:'no-referrer'})
     .then(r=>r.ok?r.json():null).then(p=>{
       if(!ctrl.signal.aborted&&typeof p?.avatar==='string'&&new URL(p.avatar).origin==='https://images.chesscomfiles.com')setAvatar({profile,url:p.avatar});
     }).catch(()=>{});
   return ()=>ctrl.abort();
 },[profile]);
 const canExplain=currentMove&&(currentA?currentA.classification!=='book':book&&!isBookPrefix(history,selected,book));
 const activeStep=coachActive?.steps[coach.step-1];
 const lineState=coachActive&&lineData?.line===coachActive?lineData:null;
 const evaluated=lineState?.rows?.[coach.step-1];
 const lineScore=!activeStep?'…':activeStep.san.includes('#')?'מט':lineState?.error?'לא זמין':!evaluated?'מנתח…':reviewScoreText(evaluated.afterScore,getLang());
 const playerRow=(color:string)=>{
   if(!currentMove)return null;
   const mine=identity.side===color,other=identity.side&&!mine;
   const label=color==='white'?'לבן':'שחור';
   const name=other&&opponent||headers[color==='white'?'White':'Black'];
   const time=replayClock(moveClocks,history,selected,color[0],headers.TimeControl,customStart);
   const left=dnaClockSeconds(time);
   return h('div',{className:'clock-row'+(other?' review-opponent':''),'data-side':color},
     other&&profile&&avatar?.profile===profile?h('img',{src:avatar.url,width:34,height:34,alt:'',referrerPolicy:'no-referrer',onError:()=>setAvatar(null)}):h('span',{'aria-hidden':true},color==='white'?'♔':'♚'),
     h('bdi',{translate:'no'},name&&name!=='?'?name:label),
     h('small',null,mine?label+' · אני':other?label+' · יריב':label),
     h('time',{dir:'ltr','aria-label':label+' '+(time||'אין נתוני שעון'),'data-low':left!=null&&left<=10,'data-active':!coachActive&&currentMove.color!==color[0]},time?time.replace(/^0:(?=\d+:)/,'').replace(/^(\d):/,'0$1:'):'--:--'));
 };
 const timing=!coach&&identity.side&&identity.side[0]===currentMove?.color&&!outcome?.kind&&explainMode!=='best'
   ?timeHint(moveClocks,selected,headers.TimeControl,customStart,currentA?.classification,dnaClockSeconds):'';
 useEffect(()=>{
   if(page!=='review'||!canExplain||coach||analyzing)return;
   const timer=setTimeout(()=>{if(!document.hidden)prepareExplanation().catch(()=>{});},300);
   return ()=>clearTimeout(timer);
 },[page,selected,history,analysis,canExplain,identity.side,coach,analyzing]);
 useEffect(()=>{
   if(page!=='review'||!history.length)return;
   const ctrl=new AbortController();
   const timeout=setTimeout(()=>ctrl.abort(),10000);
   recoverClocks(activeArchiveGame,headers,history,moveClocks,makeBoardState,dnaClockSeconds,ctrl.signal)
     .then(times=>{if(times&&!ctrl.signal.aborted)setMoveClocks(old=>old.times===moveClocks?{...old,times}:old);})
     .catch(()=>{}).finally(()=>clearTimeout(timeout));
   return ()=>{clearTimeout(timeout);ctrl.abort();};
 },[page,history,activeArchiveGame]);
 const owlKind=coachActive?evaluated?.classification:outcome?.kind||currentA?.classification;
 const visibleFen=coachActive?coachBoardView(coachActive,coach.step,coachArrowOpts()).fen:
   currentMove?(explainMode==='best'&&currentA?.bestUci?currentMove.before:currentMove.after)||positionAfterPly(history,selected).fen():game.fen();
 const isEnd=currentMove&&((!coachActive&&explainMode!=='best'&&outcome?.drawBoard)||new Chess(visibleFen).isGameOver());
 const calcLabel=isEnd?'חשב לפני הסיום':coachActive?'המשך מכאן':'חשב המשך';
 const calcFen=isEnd?(coachActive?coachActive.steps[coach.step-1]?.fenBefore:currentMove.before):visibleFen;
 const replyMate=currentA && history[selected+1]?.san?.endsWith('#') ? history[selected+1].san : null;
 const coachCopy=React.useMemo(()=>page==='review'&&currentMove?reviewMoveExplanation(Chess,currentMove.before||positionAfterPly(history,selected-1).fen(),currentMove.from+currentMove.to+(currentMove.promotion||''),currentA):'הטען PGN או משחק מ-Chess.com כדי להתחיל.',[page,history,selected,currentMove,currentA]);
 const currentClass=currentA?.classification||'good'; const currentClassLabel=moveClassLabel(currentClass,getLang());
 const scoreText=reviewScoreText(currentA?.afterScore,getLang());
 const currentWhiteChance=(coachActive?evaluated:currentA)?.whiteChanceAfter ?? 50;
 const moments=decisiveEnabled&&analysis?.moves?decisiveMoments(Chess,history,analysis.moves):null; const decisiveSet=new Set((moments||[]).map(m=>m.index));



 if(!authReady) return h('div',{className:'app-shell auth-shell'},h('main',{className:'content auth-page'},h('section',{className:'auth-card center'},h('h1',null,getLang()==='en'?'Loading Veyra...':'טוען את Veyra...'))));
 if(authOffline==='none') return h(OfflineRequiredPage,{LangButton:GlobalLanguageButton});
 if(!authConfigured) return h(SetupRequiredPage);
 const activeArchiveUsername=(archiveProvider==='chesscom'?username:lichessUsername).trim();
 const activeDailyReview=dailyReview?.owner===dailyScope.owner&&dailyReview?.date===dailyDate&&dailyReview?.provider===archiveProvider&&dailyReview?.username===activeArchiveUsername.toLowerCase()?dailyReview:null;
 const enUI=getLang()==='en';
 const navigate=(key:string)=>{
   if(key==='account')return setAuthStage('account');
   if(key==='dna')return openDnaPage();
   if(key==='stats')return openStatsPage();
   if(key==='blindfold')setBlindfoldBotId(null);
   setPage(key);
 };
 const drawer=h(Drawer,{page,en:enUI,go:navigate,learn:learnEnabled});
 const home=()=>authUser?h('div',{className:'vc-home',dir:enUI?'ltr':'rtl'},
   drawer,h('div',{className:'global-controls'},h(GlobalLanguageButton),h(GlobalAccountButton,{user:authUser,onOpen:()=>navigate('account')})),
   h('header',{className:'topbar'},h(ProductBrand,{section:'Veyra Chess'})),
   h('main',null,
     activeDailyReview&&(activeDailyReview.games?.length||activeDailyReview.status==='running'||activeDailyReview.failedCount)?
       h(DailyPanel,{report:activeDailyReview,Chess,en:enUI,onOpen:openDailyReviewGame,retry:()=>runDailyReview({force:true})}):
       h('section',{className:'yd'},h('div',{className:'yd-coach'},h(Owl,{kind:'best'}),
         h('h2',null,activeArchiveUsername?(enUI?'No review ready for yesterday':'עדיין אין סקירה למשחקי אתמול'):(enUI?'Let’s review your games':'בוא ננתח יחד את המשחקים שלך'))),
         h('button',{onClick:()=>activeArchiveUsername?runDailyReview({force:true}):navigate('archive')},activeArchiveUsername?(enUI?'Check again':'בדוק שוב'):(enUI?'Connect games':'חיבור חשבון משחקים'))),
     h(Progress,{key:JSON.stringify([authUser.id,archiveProvider,activeArchiveUsername]),games:archiveGames,provider:archiveProvider,name:activeArchiveUsername,owner:authUser.id,en:enUI,archive:()=>navigate('archive')}),
     h('div',{className:'vc-shortcuts'},...['archive','bots','review','puzzles'].map((key,i)=>h('button',{key,'data-home-destination':key,onClick:()=>navigate(key)},(enUI?['My games','Play','Review','Train']:['המשחקים שלי','שחק עכשיו','לוח וניתוח','אימון'])[i])))
   )):h(HomePage,{signedIn:!!authUser,onSignIn:()=>{setAuthStage('auth');setAuthMode('login');},onNavigate:(destination:HomeDestination)=>destination==='dna'?openDnaPage():setPage(destination),createBoard:createHomeBoard,Brand:ProductBrand,LangButton:GlobalLanguageButton,dailyReview:activeDailyReview,dailyReviewConfigured:Boolean(activeArchiveUsername),onRunDailyReview:()=>runDailyReview({force:true}),onOpenDailyReview:openDailyReviewGame});
 if(authStage==='reset'||authStage==='forgot'){const token=authStage==='reset'?(new URLSearchParams(location.search).get('reset')||''):'';return h(PasswordResetPage,{token,onDone:()=>{if(token){try{history.replaceState(null,'',location.pathname);}catch{}}setAuthStage('auth');setAuthMode('login');}});}
 if(authStage==='welcome') return home();
 if(authStage==='auth') return h(AuthPage,{mode:authMode,onModeChange:setAuthMode,onAuthed:(u)=>{authGenRef.current++;offlineModeRef.current=false;setAuthOffline('');saveOfflineSession(u);setAuthUser(u);setAuthStage('app');setPage('home');},onVerify:(e)=>{setVerifyEmail(e);setAuthStage('verify');},onForgot:()=>setAuthStage('forgot')});
 if(authStage==='verify') return h(VerifyPage,{email:verifyEmail,onBack:()=>setAuthStage('auth')});
 if(authStage==='account') return h(AccountPage,{user:authUser,onLogout:async()=>{const r=await postJson('/api/auth',{action:'logout'});if(isNetworkFailure(r)){alert(offlineLogoutText(getLang()));return;}if(!r.ok){alert(getLang()==='en'?'Could not sign out right now. You are still signed in. Please try again.':'לא הצלחנו להתנתק כרגע. אתה עדיין מחובר. נסה שוב.');return;}authGenRef.current++;offlineModeRef.current=false;setAuthOffline('');clearOfflineSession();clearUserLocalData();setUsername('');setLichessUsername('');setArchiveReviews({});setBotUnlockedIndexState(0);setSavedGames([]);setAuthUser(null);setAuthStage('auth');setAuthMode('login');},onDeleted:()=>{authGenRef.current++;offlineModeRef.current=false;setAuthOffline('');clearOfflineSession();clearUserLocalData();setUsername('');setLichessUsername('');setArchiveReviews({});setBotUnlockedIndexState(0);setSavedGames([]);setAuthUser(null);setAuthStage('welcome');try{localStorage.removeItem('tabia_onboarding_seen');}catch{}}});

 if(page==='home') return home();
 if(page==='stats'){
   const stats=buildDnaStatisticsOverview(dnaReport);
   const headline=buildHeadlineStatistics(dnaReport,includeBullet);
   const fmt=value=>value==null?'—':Number(value).toFixed(1)+'%';
   const labels={bullet:'Bullet',blitz:'Blitz',rapid:'Rapid'};
   return h('div',{className:'archive-root dna-root'},
     h('div',{className:'global-controls'},h(GlobalLanguageButton),h(GlobalAccountButton,{user:authUser,onOpen:()=>setAuthStage('account')})),
     h('header',{className:'topbar'},h(ProductBrand,{section:'Veyra Chess'}),h('div',{className:'top-actions'},
       h('button',{onClick:()=>setPage('archive')},'חזרה לארכיון'),
       h('button',{onClick:openDnaPage},'דוח DNA'))),
     h('main',{className:'dna-content','aria-busy':statsLoading},
       h('section',{className:'dna-hero'},h('span',{className:'archive-eyebrow'},'PLAYER STATISTICS'),h('h1',null,'הסטטיסטיקות שלך'),
         h('p',null,'המסך הזה משתמש בדוח DNA השמור בחשבון. הוא לא מריץ מנוע מחדש ולא שומר עותק נוסף של הניתוחים.')),
       h('section',{className:'dna-actions'},
         h('span',{className:'dna-status','aria-live':'polite'},dnaStatus),
         dnaError&&h('p',{className:'dna-error',role:'alert'},dnaError),
         h('button',{className:'archive-fetch-button',onClick:openStatsPage,disabled:statsLoading},dnaError?'נסה שוב':'רענון סטטיסטיקות')),
       !statsLoading&&!dnaError&&(stats.hasData?h(React.Fragment,null,
         h('section',{className:'dna-time-card dna-overview-card'},
           h('h2',null,'סיכום כללי'),
           h(BulletToggle,{includeBullet,onChange:setIncludeBullet}),
           headline.onlyBulletHidden?h(BulletOnlyEmptyState,{onInclude:()=>setIncludeBullet(true)}):h('div',{className:'dna-stat-grid'},
             h('div',{className:'dna-stat'},h('span',null,'משחקים שנכללו'),h('strong',null,String(headline.totalGames))),
             h('div',{className:'dna-stat'},h('span',null,'מהלכים של השחקן'),h('strong',null,String(headline.totalUserMoves))),
             h('div',{className:'dna-stat'},h('span',null,'Accuracy משוקלל לפי סוג זמן'),h('strong',null,fmt(headline.averageAccuracy))),
             h('div',{className:'dna-stat'},h('span',null,'Blunders ל־100 מהלכים'),h('strong',null,String(headline.issueRatesPer100Moves.blunder))),
             h('div',{className:'dna-stat'},h('span',null,'Mistakes ל־100 מהלכים'),h('strong',null,String(headline.issueRatesPer100Moves.mistake))),
             h('div',{className:'dna-stat'},h('span',null,'Misses ל־100 מהלכים'),h('strong',null,String(headline.issueRatesPer100Moves.miss))),
             h('div',{className:'dna-stat'},h('span',null,'Inaccuracies ל־100 מהלכים'),h('strong',null,String(headline.issueRatesPer100Moves.inaccuracy)))),
           h('p',{className:'dna-muted'},'ה־Accuracy הכללי משוקלל לפי מספר המשחקים בכל סוג זמן, על בסיס ממוצעי הסוגים המעוגלים בדוח.')),
                    weeklyEnabled&&h(WeeklyReportCard,{report:weeklyReport({archiveGames,report:dnaReport,today:localToday()}),archiveLoaded:archiveGames.length>0,lang:getLang()}),
                    h(WeeklyProgressSection,{report:dnaReport}),         h('section',{className:'dna-time-controls'},(['bullet','blitz','rapid'] as const).map(key=>{
           const bucket=stats.perTimeControl[key];
           return h('article',{className:'dna-time-card',key},
             h('div',{className:'dna-time-card-header'},h('h2',null,labels[key]),h('span',{className:'dna-count'},bucket.games+' משחקים')),
             h('div',{className:'dna-stat-grid'},
               h('div',{className:'dna-stat'},h('span',null,'Accuracy ממוצע'),h('strong',null,fmt(bucket.averageAccuracy))),
               h('div',{className:'dna-stat'},h('span',null,'מהלכי השחקן'),h('strong',null,String(bucket.userMoves))),
               h('div',{className:'dna-stat'},h('span',null,'Blunders ל־100 מהלכים'),h('strong',null,String(bucket.issueRatesPer100Moves.blunder))),
               h('div',{className:'dna-stat'},h('span',null,'Mistakes ל־100 מהלכים'),h('strong',null,String(bucket.issueRatesPer100Moves.mistake)))),
             key==='bullet'&&headline.bulletExcluded&&h(BulletExcludedNote),
             bucket.sampleIsSmall&&h('p',{className:'dna-sample-note'},'מדגם קטן: אין להסיק ממנו דפוס יציב.'),
             h('div',{className:'dna-classification-list'},['blunder','mistake','miss','inaccuracy','best','brilliant'].map(name=>
               h('div',{className:'dna-classification-row',key:name},h('span',null,name),h('strong',null,String(bucket.classificationCounts[name]||0))))));
         })),
         h(BaseMinuteTableSection,{table:dnaReport?.baseMinuteBuckets}),
         h('div',{className:'stats-secondary'},h(OpeningWinRateTable,{report:dnaReport,lang:getLang()}),h(AcplCard,{report:dnaReport,lang:getLang()})),
         h('section',{className:'dna-time-card'},
           h('h2',null,'Blindfold'),
           h('p',{className:'dna-muted'},'נתוני Blindfold אינם נמצאים בדוח ניתוח המשחקים. כדי לחשב סטטיסטיקות אמינות צריך לשמור סיכומי אימון קומפקטיים, כמו שלב, תוצאה ומשך, ולא לנחש אותם מתוך משחקים רגילים. כרגע לא מוצגים מדדים שאין להם מקור נתונים מאומת.'),
           h('button',{className:'archive-fetch-button',onClick:openDnaPage},'פתיחת דוח DNA')),
       ):h('section',{className:'dna-time-card'},
         h('h2',null,'אין עדיין נתוני DNA שמורים'),
         h('p',{className:'dna-muted'},'צרו דוח DNA כדי שהסטטיסטיקות הכלליות יוכלו להשתמש בניתוחים השמורים במקום לחשב הכול מחדש.'),
         h('button',{className:'archive-fetch-button',onClick:openDnaPage},'יצירת דוח DNA')))
     )
   );
 }
 if(page==='dna'){
   const classes=[['bullet','Bullet'],['blitz','Blitz'],['rapid','Rapid']];
   const controls=dnaReport?.timeControls||{};
   const fmt=value=>value==null?'—':Number(value).toFixed(1)+'%';
   return h('div',{className:'archive-root dna-root'},
     h('div',{className:'global-controls'},h(GlobalLanguageButton),h(GlobalAccountButton,{user:authUser,onOpen:()=>setAuthStage('account')})),
     h('header',{className:'topbar'},h(ProductBrand,{section:'Veyra Chess'}),drawer),
     h('main',{className:'dna-content'},
       h('section',{className:'dna-hero'},h('span',{className:'archive-eyebrow'},'CHESS DNA'),h('h1',null,'דוח סגנון המשחק שלך'),h('p',null,'ניתוח מבוסס מנוע של המשחקים האחרונים. כל סוג זמן מחושב בנפרד, והדוח לא יסומן כשמור אם השרת לא אישר את השמירה.')),
       h('section',{className:'dna-actions'},
         h('div',{className:'dna-user-row'},
           h('div',{className:'archive-provider-tabs'},
             h('button',{className:archiveProvider==='chesscom'?'active':'',disabled:dnaRunning,onClick:()=>setArchiveProvider('chesscom')},'Chess.com'),
             h('button',{className:archiveProvider==='lichess'?'active':'',disabled:dnaRunning,onClick:()=>setArchiveProvider('lichess')},'Lichess')),
           h('label',{className:'archive-input-wrap'},h('span',null,'שם משתמש'),h('input',{value:archiveProvider==='chesscom'?username:lichessUsername,disabled:dnaRunning,onChange:e=>archiveProvider==='chesscom'?setUsername(e.target.value):setLichessUsername(e.target.value),placeholder:archiveProvider==='chesscom'?'Chess.com username':'Lichess username','aria-label':'שם משתמש לדוח DNA',dir:'ltr',onKeyDown:e=>{if(e.key==='Enter'&&!dnaRunning&&(archiveProvider==='chesscom'?username:lichessUsername).trim())runDnaReview();}}))),
         h(DnaCustomCountsBar,{counts:dnaCustomCounts,disabled:dnaRunning,onChange:setDnaCustomCounts}),
         h('button',{className:'archive-fetch-button',disabled:dnaRunning||!(archiveProvider==='chesscom'?username:lichessUsername).trim(),onClick:runDnaReview},dnaRunning?'מנתח ושומר במקביל…':dnaError?'ניסיון נוסף לסריקת DNA':'יצירת / עדכון דוח DNA'),
         dnaRunning&&h('button',{className:'dna-cancel-button',onClick:()=>{dnaCancelRef.current=true;dnaPoolRef.current?.terminateAll();dnaPoolRef.current=null;setDnaStatus('עוצר מיידית את כל מנועי הניתוח...');}},'ביטול ניתוח'),
         h('span',{className:'dna-status','aria-live':'polite'},dnaStatus),
         dnaRunning&&h('div',{className:'dna-progress'},h('div',{className:'dna-progress-track'},h('div',{className:'dna-progress-fill',style:{width:(dnaProgress.total?Math.round(dnaProgress.done/dnaProgress.total*100):0)+'%'}})),h('span',null,dnaProgress.done+' / '+dnaProgress.total+' משחקים')),
         dnaError&&h('p',{className:'dna-error',role:'alert'},dnaError)
       ),
       h(DnaTiltClockSection,{archiveGames,dnaReport,analyzedGames:evolutionState?.learnedGames,onOpenCourses:()=>setPage('courses')}),
       dnaReport&&h('section',{className:'dna-report'},
         h('div',{className:'dna-report-meta'},'גרסת דוח '+(dnaReport.schemaVersion||'—')+' · נוצר '+(dnaReport.generatedAt?new Date(dnaReport.generatedAt).toLocaleString('he-IL'):'תאריך לא זמין')),
         dnaReport.source?.warning&&h('p',{className:'dna-sample-note'},dnaReport.source.warning),
         h(DnaCourseRecommendation,{state:evolutionState?.userId===authUser?.id ? evolutionState : null, onOpen:entry=>{setCourseEntry(entry);setPage('courses');}}),
         h('div',{className:'dna-time-controls'},classes.map(([key,label])=>{
           const bucket=controls[key]||{};
           const openings=Array.isArray(bucket.openings)?bucket.openings:[];
           return h('article',{className:'dna-time-card',key},
             h('div',{className:'dna-time-card-header'},h('h2',null,label),h('span',{className:'dna-count'},(bucket.count||0)+' / 25 משחקים')),
             h('div',{className:'dna-stat-grid'},
               h('div',{className:'dna-stat'},h('span',null,'Accuracy ממוצע'),h('strong',null,fmt(bucket.averageAccuracy))),
               h('div',{className:'dna-stat'},h('span',null,'מהלכי השחקן'),h('strong',null,String(bucket.userMoves||0))),
               h('div',{className:'dna-stat'},h('span',null,'טעויות גסות ל־100 מהלכים'),h('strong',null,String(bucket.issueRatesPer100Moves?.blunder??0))),
               h('div',{className:'dna-stat'},h('span',null,'טעויות ל־100 מהלכים'),h('strong',null,String(bucket.issueRatesPer100Moves?.mistake??0))),
               h('div',{className:'dna-stat'},h('span',null,'מהלכים בשעון נמוך מתוך מהלכים עם נתוני שעון'),h('strong',null,bucket.clock?.lowTimeRatePer100Moves==null?'—':String(bucket.clock.lowTimeRatePer100Moves)+'%'))
             ),
             bucket.count<5&&h('p',{className:'dna-sample-note'},'מדגם קטן: אין להסיק ממנו דפוס יציב.'),
             bucket.clock?.lowTimeRatePer100Moves==null&&h('p',{className:'dna-muted'},'אין נתוני שעון מלאים מספיקים למדד ניהול זמן.'),
             h('h3',null,'פתיחות נפוצות'),
             openings.length?h('ol',{className:'dna-opening-list'},openings.slice(0,5).map(item=>h('li',{key:item.name},h('span',null,item.name),h('strong',null,String(item.games))))):h('p',{className:'dna-muted'},'אין מספיק נתונים לפתיחות.'),
             h('h3',null,'איכות המהלכים שלך'),
             h('div',{className:'dna-classification-list'},['blunder','miss','mistake','inaccuracy','best','brilliant'].map(name=>h('div',{className:'dna-classification-row',key:name},h('span',null,name),h('strong',null,String(bucket.classificationCounts?.[name]||0)))))
           );
         })),
         h(BaseMinuteTableSection,{table:dnaReport.baseMinuteBuckets}),
         dnaReport.execution&&h('p',{className:'dna-report-meta'},'עיבוד: '+dnaReport.execution.selected+' נבחרו · '+dnaReport.execution.reused+' ניתוחים ממוחזרים · '+dnaReport.execution.analyzed+' נותחו מחדש · '+dnaReport.execution.failed+' נכשלו · '+dnaReport.execution.saved+' נשמרו'),
         dnaReport.selection&&h('details',{className:'dna-selection-details'},h('summary',null,'איך נבחרו המשחקים?'),h('p',null,'נבדקו '+dnaReport.selection.fetched+' משחקים; '+dnaReport.selection.duplicates+' כפילויות הוסרו, '+dnaReport.selection.excludedUnknownTimeClass+' משחקים הוחרגו כי סוג הזמן אינו ודאי, ו-'+dnaReport.selection.excludedInvalid+' משחקים נפסלו בגלל נתונים לא תקינים.')),
         h('p',{className:'dna-disclaimer'},'המדדים הם חישובים של Veyra על בסיס המנוע הקיים; הם אינם דירוג רשמי של Chess.com או Lichess.')
       )
     )
   );
 }

  if(page==='legends') return h(LegendsPage,{bots,onBack:()=>setPage('archive'),chooseBotMove,onBlindfold:()=>{setBlindfoldBotId('tal');setPage('blindfold');},onReview:(gamePgn)=>{try{const parsed=makeBoardState(gamePgn);setPgn(gamePgn);setMoveClocks(reviewClocks(gamePgn,parsed.hist,dnaClockSeconds));setActiveArchiveGame(null);setGame(parsed.c);setHistory(parsed.hist);setSelected(parsed.hist.length?0:-1);setAnalysis(null);setStatus('משחק האגדות נטען לסקירה הרגילה.');setPage('review');}catch{setStatus('לא הצלחתי להעביר את משחק האגדות לסקירה.');}}});
   if(page==='blindfold') return h(BlindfoldTrainingPage,{bots,initialBotId:blindfoldBotId,onBack:()=>setPage('archive'),chooseBotMove,onReview:(gamePgn)=>{try{const parsed=makeBoardState(gamePgn);setPgn(gamePgn);setMoveClocks(reviewClocks(gamePgn,parsed.hist,dnaClockSeconds));setActiveArchiveGame(null);setGame(parsed.c);setHistory(parsed.hist);setSelected(parsed.hist.length?0:-1);setAnalysis(null);setStatus('משחק השחמט העיוור נטען לסקירה רגילה.');setPage('review');}catch{setStatus('לא הצלחתי להעביר את המשחק לסקירה.');}}});
 if(page==='archive'){
   const dayKeys=Array.from(new Set(archiveGames.map(g=>g.date||'unknown')));
   const formatArchiveDay=(day)=>day==='unknown'?'תאריך לא ידוע':new Date(day+'T12:00:00').toLocaleDateString('he-IL',{day:'numeric',month:'long',year:'numeric'});
   const resultLabel=(result)=>result==='win'?'ניצחון':result==='loss'?'הפסד':result==='draw'?'תיקו':'תוצאה לא ידועה';
   const renderArchiveCard=(g,demo=false)=>h('article',{key:g.id,className:'archive-game-card '+(g.result==='win'?'is-win':g.result==='loss'?'is-loss':'is-draw')+(demo?' archive-demo-game':'')},
     h('span',{className:'archive-result-bar','aria-hidden':true}),
     h('div',{className:'archive-card-info'},
       h('div',{className:'archive-card-title'},h('strong',null,g.opponent||'יריב לא ידוע'),h('span',{className:'archive-opponent-rating'},g.opponentRating?'('+g.opponentRating+')':'(דירוג לא זמין)'),h('span',{className:'archive-result-pill '+(g.result==='win'?'is-win':g.result==='loss'?'is-loss':'is-draw')},resultLabel(g.result))),
       h('div',{className:'archive-card-meta'},
         h('span',null,(g.timeClass==='blitz'?'⚡':g.timeClass==='bullet'?'⌁':'⏱')+' '+(g.timeClass==='rapid'?'Rapid':g.timeClass==='blitz'?'Blitz':g.timeClass==='bullet'?'Bullet':g.timeClass==='classical'?'Classical':g.timeClass==='daily'?'Daily':'Chess')),
         h('span',null,'קצב '+(g.timeControlLabel||'לא ידוע')),
         h('span',null,(g.opening||'פתיחה לא זוהתה')),
         h('span',null,(g.moveCount||0)+' מהלכים'),
         h('span',null,(g.finishReason||'סיום לא ידוע'))
       ),
       archiveReviews[g.id]&&h('span',{className:'archive-accuracy-badge'},'Accuracy '+Number(archiveReviews[g.id].accuracy).toFixed(1)+'%'+(archiveReviews[g.id].rating?' · Rating '+archiveReviews[g.id].rating:'')),
       demo&&h('span',{className:'archive-demo-label'},'משחק דוגמה — לא נמשך מחשבון אמיתי')
     ),
     h('button',{className:'archive-analyze-button',onClick:()=>importGame(g)},'Analyze →')
   );
   const activeUsername=archiveProvider==='chesscom'?username:lichessUsername;
   return h('div',{className:'archive-root'},
     h('div',{className:'global-controls'},h(GlobalLanguageButton),h(GlobalAccountButton,{user:authUser,onOpen:()=>setAuthStage('account')})),
     h('header',{className:'topbar'},
       h(ProductBrand,{section:'Veyra Chess'}),
         h('span',{className:'sync-status',title:'סנכרון נתוני החשבון בין מכשירים'},accountSyncStatus==='saving'?'מסנכרן…':accountSyncStatus==='synced'?'מסונכרן':accountSyncStatus==='error'?'שגיאת סנכרון':''),
       drawer
     ),
     h('main',{className:'archive-content'},
       h('section',{className:'archive-hero'},
         h('span',{className:'archive-eyebrow'},'YOUR GAME ARCHIVE'),
         h('h1',null,'המשחקים שלך. בלי רעש.'),
         h('p',null,'חבר Chess.com או Lichess, מצא את המשחק שאתה מחפש, ולחץ Analyze כדי לפתוח אותו בלוח ובמאמן הקיימים.')
       ),
       h('section',{className:'archive-search-panel'},
         h('div',{className:'archive-provider-tabs'},
           h('button',{className:archiveProvider==='chesscom'?'active':'',onClick:()=>{setArchiveProvider('chesscom');try{localStorage.setItem('veyra_archive_provider_v1','chesscom');}catch{}setArchiveGames([]);setArchiveError('');setArchiveWarning('');setArchiveLoadedProvider('');}},'Chess.com'),
           h('button',{className:archiveProvider==='lichess'?'active':'',onClick:()=>{setArchiveProvider('lichess');try{localStorage.setItem('veyra_archive_provider_v1','lichess');}catch{}setArchiveGames([]);setArchiveError('');setArchiveWarning('');setArchiveLoadedProvider('');}},'Lichess')
         ),
         h('div',{className:'archive-search-row'},
           h('label',{className:'archive-input-wrap'},h('span',null,'שם משתמש'),h('input',{value:activeUsername,onChange:e=>archiveProvider==='chesscom'?setUsername(e.target.value):setLichessUsername(e.target.value),placeholder:archiveProvider==='chesscom'?'Chess.com username':'Lichess username','aria-label':'שם משתמש',onKeyDown:e=>{if(e.key==='Enter')fetchArchive();}})),
           h('button',{className:'archive-fetch-button',disabled:archiveLoading,onClick:fetchArchive},archiveLoading?'טוען משחקים…':'טעינת 100 המשחקים האחרונים')
         ),
         h('div',{className:'archive-status','aria-live':'polite'},archiveLoading?'מתחבר לשירות ומביא משחקים…':archiveError?archiveError:archiveWarning?archiveWarning:archiveGames.length?'נטענו '+archiveGames.length+' משחקים מ-'+(archiveLoadedProvider==='lichess'?'Lichess':'Chess.com')+'.':'המשחקים ייטענו רק אחרי שתכניס שם משתמש.'),
         archiveError&&h('button',{className:'archive-retry-button',onClick:fetchArchive,disabled:archiveLoading},'נסה שוב')
       ),
       !archiveLoading && !analyzing && h(DailyPanel,{
         report:activeDailyReview,Chess,en:getLang()==='en',
         onOpen:openDailyReviewGame,retry:()=>runDailyReview({force:true})
       }),
       h(DailyMicroLoopCard,{
         state:microLoop,
         onStartRewind:()=>{const cands=extractBlunderRewindCandidates(evolutionState?.learnedGames?.length?evolutionState.learnedGames:archiveGames,Chess,1);const target=evolutionState?.personalBot?.active||publicOrenBot?.activeSnapshot||orenBaselineProfile||bots[0];if(cands[0]&&target){launchCustomBotGame(target,{start:cands[0].start,level:2},cands[0].playerSide,true,'archive',{stepId:'blunder-rewind',titleHe:'חזרה לשגיאה (Blunder Rewind)',goalHe:cands[0].goalHe,targetCleanMoves:3,requiresWin:false});}else setPage('bots');},
         onOpenCourses:()=>setPage('courses'),
         onStartEndgame:()=>{const capa=bots.find(b=>b.id==='capablanca')||bots[0];launchCustomBotGame(capa,{start:{baseFen:'7k/5Q2/6K1/8/8/8/8/8 w - - 0 1',moves:[],fen:'7k/5Q2/6K1/8/8/8/8/8 w - - 0 1',reviewable:false},level:2},'white',true,'archive',{stepId:'endgame-drill',titleHe:'תרגיל סיום (מלכה ומלך מול מלך)',goalHe:'סגור מט נקי מול קפבלנקה כדי להשלים את המשימה.',targetCleanMoves:1,requiresWin:true});}
       }),
       h('section',{className:'archive-section'},
         h('div',{className:'archive-section-heading'},h('h2',null,'הארכיון'),h('span',null,archiveGames.length?archiveGames.length+' משחקים':'המשחקים החדשים ביותר תחילה')),
         archiveGames.length?dayKeys.map(day=>{
           const group=archiveGames.filter(g=>(g.date||'unknown')===day);
           const wins=group.filter(g=>g.result==='win').length;
           const losses=group.filter(g=>g.result==='loss').length;
           const draws=group.filter(g=>g.result==='draw').length;
           return h('section',{className:'archive-day-group',key:day},
             h('div',{className:'archive-day-heading'},h('strong',null,formatArchiveDay(day)),h('span',{className:'archive-day-summary'},wins+'W | '+losses+'L'+(draws?' | '+draws+'D':''))),
             h('div',{className:'archive-game-list'},group.map(g=>renderArchiveCard(g,false)))
           );
         }):h('div',{className:'archive-empty-state'},h('strong',null,'עדיין אין משחקים להצגה'),h('p',null,'הכנס שם משתמש ולחץ על טעינת המשחקים. אפשר גם לבדוק את מסלול החיבור עם משחק הדוגמה למטה.'))
       ),
       h('section',{className:'archive-demo-section'},
         h('div',{className:'archive-section-heading'},h('h2',null,'בדיקת החיבור ללוח'),h('span',null,'Demo · לא נספר בארכיון החשבון')),
         h('div',{className:'archive-game-list'},renderArchiveCard(DEMO_ARCHIVE_GAME,true))
       ),
       authUser&&h('section',{className:'archive-saved-section'},
         h('div',{className:'archive-section-heading'},h('h2',null,'משחקים שמורים'),h('span',null,savedGames.length+' משחקים')),
         savedGames.length
           ? h('div',{className:'archive-game-list'},
               savedGames.map(g =>
                 h('article',{key:g.id,className:'archive-game-card is-draw'},
                   h('span',{className:'archive-result-bar','aria-hidden':true}),
                   h('div',{className:'archive-card-info'},
                     h('div',{className:'archive-card-title'},
                       h('strong',null,(g.meta?.black||'Black')+' vs '+(g.meta?.white||'White')),
                       h('span',{className:'archive-opponent-rating'},(g.created_at||'').slice(0,10))
                     ),
                     h('div',{className:'archive-card-meta'},h('span',null,'משחק ששמור בחשבון'))
                   ),
                   h('button',{className:'archive-analyze-button',onClick:()=>openSavedGame(g.id)},'פתח →')
                 )
               )
             )
           : h('div',{className:'archive-empty-state'},'אין עדיין משחקים שמורים.')
       )
     )
   );
 }
 if(page==='clock') return h(ChessClockPage,{onBack:()=>setPage('review')});
 if(page==='openings'||page==='daily-openings') return h(OpeningsPage,{user:authUser,analyzePosition,onBack:()=>setPage(page==='daily-openings'?'daily-streak':'review'),onStartBotPractice:({botId,opening,line,playerSide:side,minutes})=>{
  const targetBot=bots.find(b=>b.id===botId||b.slug===botId)||bots.find(b=>b.id==='tal')||bots[0];
  const botColor=side==='white'?'b':'w';
  const trainingBook=buildBotTrainingRepertoire(opening,line,botColor);
  const enrichedBot={
    ...targetBot,
    openingsAsWhite:botColor==='w'?trainingBook.openingsAsWhite:(targetBot.openingsAsWhite||[]),
    openingsAsBlack:botColor==='b'?trainingBook.openingsAsBlack:(targetBot.openingsAsBlack||[]),
    gambits:[],
    searchDepthCap:null,
  };
  setSelectedBot(enrichedBot);
  setPlayerSide(side);
  setClockMinutes(minutes);
  setBotStart({start:{baseFen:'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',moves:[],fen:'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',reviewable:true},level:4});
  setBotGameSource(page);
  setPage('botgame');
 }});
 if(page==='botgame' && botGameSource==='courses' && (!authUser?.id || authUser.id!==botStart?.ownerId)) return h('button',{onClick:()=>setPage('courses')},'חזרה לקורסים');
 if(page==='botgame') return h(BotGame,{plusAnalysis:analyzePosition,onCoursePosition:botGameSource==='courses'?(game)=>updateEvolutionState(prev=>saveCourseGamePosition(prev, botStart, game, playerSide, selectedBot)):null,bot:selectedBot||bots[0]||{name:'Bot',elo:300},botIndex:(selectedBot?.isAdaptivePersonalBot||selectedBot?.isPublicOrenBot)?-1:bots.findIndex(b=>b.slug===selectedBot?.slug),sideChoice:playerSide,minutes:clockMinutes,start:botStart?.start,level:botStart?.level,coachDefault:botCoachDefault,microMission:activeMicroMission,onMicroMissionComplete:(stepId)=>handleToggleMicroStep(stepId,true),onGameFinished:({won,botIndex,pgn:gamePgn,moves,meta})=>{const saved=!!(authUser&&gamePgn&&moves);if(saved)saveGameToAccount(gamePgn,moves,meta);if(won&&!botStart&&botIndex>=0&&selectedBot?.slug)setDefeatedBots(recordDefeatedBot(selectedBot.slug));return {next:null,saved};},onReview:(gamePgn)=>{try{const parsed=makeBoardState(gamePgn);setPgn(gamePgn);setMoveClocks(reviewClocks(gamePgn,parsed.hist,dnaClockSeconds));setActiveArchiveGame(null);setGame(parsed.c);setHistory(parsed.hist);setSelected(parsed.hist.length?0:-1);setAnalysis(null);setStatus('משחק הבוט נטען לסקירה.');setPage('review');}catch{setStatus('לא הצלחתי להעביר את משחק הבוט לסקירה.')}},backLabel:botGameSource==='openings'||botGameSource==='daily-openings'?'חזרה לפתיחות':'חזרה לבוטים',onBack:()=>setPage(botGameSource==='openings'||botGameSource==='daily-openings'?botGameSource:'bots'),returnOverride:botGameSource==='courses'?{label:'חזרה לקורסים',go:()=>{setCourseEntry('resume');setPage('courses');}}:botGameSource==='archive'?{label:'חזרה לארכיון',go:()=>setPage('archive')}:botGameSource==='adaptive'?{label:'חזרה ל-Adaptive',go:()=>setPage('adaptive')}:null});

 if(page==='analyze-yourself') return h(AnalyzeYourselfPage,{key:authUser?.id||'',archiveGames,authUser,onBack:()=>setPage('archive')});
 if(page==='courses') return h(BotCoursesPage,{PracticeLine,MateCourse,key:authUser?.id||'guest',entry:courseEntry,onEntered:()=>setCourseEntry('list'),bots:orenBaselineProfile?[...bots,orenBaselineProfile]:bots,dnaReport,tiltReport:analyzeTiltAndClock(collectTiltClockGames(archiveGames,dnaReport,evolutionState?.learnedGames)),evolutionState:evolutionState?.userId===authUser?.id?evolutionState:null,authUser,isOffline:isBrowserOffline,analyzePosition,onBack:()=>setPage('archive'),onLaunchSparringBot:(teacher,fen,side)=>
   launchCoursePractice({ evolutionState, userId:authUser?.id, monthlyOwnerId, courseLaunchContext, launchCustomBotGame },teacher,fen,side),onMicroStepComplete:()=>handleToggleMicroStep('course-step',true),onUpdateEvolutionState:updateEvolutionState,Brand:ProductBrand,LangButton:GlobalLanguageButton});
 if(page==='learn'&&learnEnabled) return h(LearnPage,{bots,progress:learnProgress,onProgress:setLearnProgress,dnaReport:dnaPlanEnabled?dnaReport:null,onPuzzles:()=>setPage('puzzles'),onDna:dnaPlanEnabled?openDnaPage:undefined,mistakes:mistakeReviewEnabled?mistakeReview:undefined,onMistakes:setMistakeReview,onBack:()=>setPage('archive'),Brand:ProductBrand,LangButton:GlobalLanguageButton});
 if(page==='daily-streak') return h(DailyStreakPage,{key:authUser?.id||'',userId:authUser?.id||'',onBack:()=>setPage('archive'),onPuzzles:()=>setPage('daily-puzzles'),onOpenings:()=>setPage('daily-openings'),Brand:ProductBrand,LangButton:GlobalLanguageButton});
 if(page==='puzzles'||page==='daily-puzzles') return h(PuzzlesPage,{analyzePosition,onBack:()=>setPage('archive'),onDailyStreak:()=>setPage('daily-streak'),initialTab:page==='daily-puzzles'?'streak':undefined,Brand:ProductBrand,LangButton:GlobalLanguageButton,authUser});
 if(page==='bots') {
   const en=getLang()==='en';
   const grouped=groupBots(bots);
   const visibleGroups=botGroupFilter==='all'?grouped:grouped.filter(g=>g.group.id===botGroupFilter);
   return h('div',{className:'app-shell'},
     h('header',{className:'topbar'},h(ProductBrand,{section:'Veyra Chess'}),h(GlobalLanguageButton),drawer),
     h('main',{className:'content bots-page'},
       h('div',{className:'hero-row bot-progress-hero'},
         h('div',null,h('span',{className:'eyebrow'},'BOT ROSTER'),h('h1',null,en?'Choose an opponent by level':'בחר יריב לפי רמה'),h('p',{className:'muted'},en?`All ${bots.length} bots are open to play across 5 skill groups.`:`כל ${bots.length} הבוטים פתוחים למשחק ב־5 קבוצות רמה.`)),
         h('div',{className:'bot-level-ring'},h('b',null,`${defeatedBots.size}`),h('span',null,en?`/${bots.length} won`:`/${bots.length} נוצחו`))
       ),
       h(PastYouBotPanel,{bots,orenBaselineProfile,publicOrenBot,evolutionState,authUser,isOwner:isOwnerAccount,isMonthlyOwner:Boolean(monthlyOwnerId && monthlyOwnerId===authUser?.id),isOffline:isBrowserOffline,onPlayBot:(b)=>launchCustomBotGame(b,null,null,false,'bots'),onOpenDna:openDnaPage}),
       h('section',{className:'bot-controls'},
         h('label',null,'הצד שלך',h('select',{value:playerSide,onChange:e=>setPlayerSide(e.target.value)},h('option',{value:'white'},'לבן'),h('option',{value:'black'},'שחור'),h('option',{value:'random'},'אקראי'))),
         h('label',null,'זמן',h('select',{value:clockMinutes,onChange:e=>setClockMinutes(Number(e.target.value))},h('option',{value:10},'10 דקות'),h('option',{value:5},'5 דקות'),h('option',{value:3},'3 דקות'))),
         h('button',{className:'primary',disabled:!selectedBot,onClick:()=>{setBotGameSource('bots');setPage('botgame');}},selectedBot?(en?'Start game':'התחל משחק'):(en?'Choose a bot':'בחר בוט'))
       ),
       h('div',{className:'bot-group-tabs',role:'tablist','aria-label':en?'Bot skill groups':'קבוצות רמה'},
         h('button',{type:'button',role:'tab','aria-selected':botGroupFilter==='all',className:'bot-group-tab '+(botGroupFilter==='all'?'active':''),onClick:()=>setBotGroupFilter('all')},en?`All (${bots.length})`:`הכל (${bots.length})`),
         grouped.map(({group,bots:items})=>h('button',{key:group.id,type:'button',role:'tab','aria-selected':botGroupFilter===group.id,className:'bot-group-tab '+(botGroupFilter===group.id?'active':''),onClick:()=>setBotGroupFilter(group.id)},`${botGroupLabel(group,en?'en':'he')} (${items.length})`))
       ),
       visibleGroups.map(({group,bots:items})=>h('section',{key:group.id,className:'bot-group-section','data-bot-group':group.id},
         h('div',{className:'bot-group-header'},
           h('div',null,h('h2',null,botGroupLabel(group,en?'en':'he')),h('p',{className:'muted'},botGroupDescription(group,en?'en':'he'))),
           h('span',{className:'stage-pill'},group.eloRange)
         ),
         h('div',{className:'bot-grid'},items.map((b)=>{
           const idx=bots.findIndex(x=>x.slug===b.slug);
           const defeated=defeatedBots.has(b.slug);
           return h('button',{key:b.slug||b.name,'data-bot-index':idx,'data-bot-slug':b.slug,className:'bot-card '+(selectedBot?.slug===b.slug?'selected':''),onClick:()=>{setSelectedBot(b);setStatus(`בחרת את ${b.name}.`);telemetry('bot_game_started',{botIndex:idx})}},
             h('div',{className:'bot-avatar',style:{background:palette(Math.max(0,idx))}},b.piece||'♟'),
             h('div',{className:'bot-meta'},
               h('div',{className:'bot-title-row'},h('b',null,b.name),defeated&&h('span',{className:'bot-defeated-badge'},en?'✓ Defeated':'✓ נוצח')),
               h('span',null,`${b.title} • ${b.elo} Elo`),
               h('small',null,b.flavor||''),
               h('small',{className:'bot-origin'},`${b.era||''} · ${b.region||''}`),
               h('small',{className:'bot-tier'},`${botGroupLabel(getBotGroup(b),en?'en':'he')} • ${b.styleLabel||'אוניברסלי'}`)
             )
           );
         }))
       )),
       h('section',{className:'panel bot-campaign-note'},h('b',null,en?'Open access':'גישה חופשית'),h('p',{className:'muted'},en?'All 61 bots are open to play anytime. Recorded wins against each bot are saved on your device.':'כל 61 הבוטים פתוחים למשחק בכל עת. ניצחונות מתועדים מול כל בוט נשמרים במכשיר שלך.')),
       h(BlunderRewindPanel,{archiveGames:evolutionState?.learnedGames?.length?evolutionState.learnedGames:archiveGames,onLaunchRewind:(cand)=>{const target=evolutionState?.personalBot?.active||publicOrenBot?.activeSnapshot||orenBaselineProfile||bots[0];launchCustomBotGame(target,{start:cand.start,level:2},cand.playerSide,true,'bots',{stepId:'blunder-rewind',titleHe:'חזרה לשגיאה (Blunder Rewind)',goalHe:cand.goalHe,targetCleanMoves:3,requiresWin:false});}})
     )
   );
 }

 if(page==='adaptive') {
   return h('div',{className:'app-shell'},h('div',{className:'global-controls'},h(GlobalLanguageButton),h(GlobalAccountButton,{user:authUser,onOpen:()=>setAuthStage('account')})),h('header',{className:'topbar'},h(ProductBrand,{section:'Adaptive Bots'}),drawer),h('main',{className:'content adaptive-page'},h('section',{className:'hero-row'},h('div',null,h('span',{className:'eyebrow'},'LEARNING SYSTEM'),h('h1',null,'Adaptive Bots'),h('p',{className:'muted'},'המערכת יכולה ללמוד מדפוסים מצטברים של משתמשים ולהתאים את רמת האימון, בלי לשלוח PGN גולמי למודל המשותף.'))),h(PastYouBotPanel,{bots,orenBaselineProfile,publicOrenBot,evolutionState,authUser,isOwner:isOwnerAccount,isMonthlyOwner:Boolean(monthlyOwnerId && monthlyOwnerId===authUser?.id),isOffline:isBrowserOffline,onPlayBot:(b)=>launchCustomBotGame(b,null,null,false,'adaptive'),onOpenDna:openDnaPage}),h('section',{className:'adaptive-grid'},h('div',{className:'panel'},h('h2',null,'הפרופיל האישי שלך'),h('p',{className:'muted'},adaptiveOptIn?'שיפור המערכת פעיל. המערכת יכולה לשלוח סיגנלים מצטברים.':'שיפור המערכת כבוי. שום סיגנל Adaptive לא נשלח לשרת.'),h('label',{className:'toggle-row'},h('input',{type:'checkbox',checked:adaptiveOptIn,onChange:e=>toggleAdaptive(e.target.checked)}),h('span',null,'אפשר שיפור Adaptive')),h('div',{className:'adaptive-pill-row'},h('span',{className:'adaptive-pill'},adaptiveOptIn?'ON':'OFF'),h('span',{className:'muted'},'השליטה אצלך'))),h('div',{className:'panel'},h('h2',null,'מה הבוט לומד'),h('div',{className:'adaptive-list'},['עקרונות הטעויות שחוזרים אצלך','שלב המשחק שבו הטעות קורית','חומרת הטעות','קצב ההסתגלות לרמת היריב'].map(x=>h('div',{key:x},'✓ ',x))),h('p',{className:'muted'},'המערכת המשותפת מקבלת סיגנלים מצטברים בלבד.'))),h('section',{className:'panel'},h('h2',null,'למידה בין משתמשים'),h('p',{className:'muted'},'כאשר שיפור המערכת פעיל, סיגנלים מצטברים ממשתמשים שונים יכולים לשפר את התנהגות ה-Adaptive Bot.')),
     h('section',{className:'panel'},h('h2',null,'אבטחה ופרטיות'),h('p',{className:'muted'},'לפני פרסום מלא יש להשלים את audit האבטחה, הפרטיות וההרשאות בסביבת השרת האמיתית.'),h('a',{href:'/legal/privacy.html',target:'_blank'},'מדיניות פרטיות'))));
 }

 if(page==='windows') return h('div',{className:'app-shell'},h('div',{className:'global-controls'},h(GlobalLanguageButton),h(GlobalAccountButton,{user:authUser,onOpen:()=>setAuthStage('account')})),h('header',{className:'topbar'},h(ProductBrand,{section:'Windows'}),drawer),h('main',{className:'content'},h('section',{className:'hero-row'},h('div',null,h('span',{className:'eyebrow'},'WINDOWS'),h('h1',null,'Veyra Chess על Windows'),h('p',{className:'muted'},'אותה אפליקציה, עטופה כ-PWA כדי לא לשכפל את המוצר או הלוגיקה.')),h('div',{className:'top-actions'},h('a',{className:'button-link primary',href:'/download.html',target:'_blank'},'עמוד הורדה ל-Windows'))),h('section',{className:'panel'},h('h2',null,'איך זה עובד'),h('p',{className:'muted'},'המערכת נשארת מחוברת לאינטרנט ומשתמשת באותה שכבת backend ונתונים כמו גרסת הדפדפן.'))));

 if(page==='admin') {
   if(!isAdmin) return h('div',{className:'app-shell'},h('header',{className:'topbar'},h(ProductBrand,{section:'Admin'})),h('main',{className:'content'},h('section',{className:'panel admin-auth'},h('h1',null,'כניסת Admin'),h('p',{className:'muted'},'זיהוי המנהל נקבע בצד השרת. הדפדפן אינו בוחר את זהות ה־Admin.'),h('input',{value:adminPassword,onChange:e=>setAdminPassword(e.target.value),placeholder:'Admin password',type:'password',autoComplete:'current-password'}),h('button',{className:'primary',onClick:adminLogin},'כניסה'),h('a',{href:'mailto:'+SUPPORT_EMAIL},'תמיכה'))));
   return h('div',{className:'app-shell'},
     h('div',{className:'global-controls'},h(GlobalLanguageButton),h(GlobalAccountButton,{user:authUser,onOpen:()=>setAuthStage('account')})),
     h('header',{className:'topbar'},
       h(ProductBrand,{section:'Admin'}),
       h('div',{className:'top-actions'},
         h('span',{className:'admin-chip'},adminEmail||SUPPORT_EMAIL),
         h('button',{onClick:adminLogout},'יציאה')
       )
     ),
     h('main',{className:'content admin-page'},
       h('section',{className:'hero-row'},
         h('div',null,
           h('span',{className:'eyebrow'},'ADMIN CONTROL'),
           h('h1',null,'מרכז שליטה'),
           h('p',{className:'muted'},'אתה יכול לערוך תוכן בלי לשנות את לוגיקת המשחק עצמה.')
         ),
         h('div',{className:'top-actions'},h('button',{className:'primary',onClick:openAdminStats},'רענן סטטיסטיקה'))
       ),
       h('section',{className:'admin-grid'},
         h('div',{className:'panel'},
           h('h2',null,'עריכת בוט'),
           h('select',{value:adminBotSlug,onChange:e=>{const b=bots.find(x=>x.slug===e.target.value);selectAdminBot(b);}},
             h('option',{value:''},'בחר בוט'),
             bots.map(b=>h('option',{key:b.slug,value:b.slug},`${b.name} • ${b.elo}`))
           ),
           adminBotDraft&&h('div',{className:'admin-form'},
             [['name','שם'],['title','תואר'],['elo','Elo'],['tier','Tier'],['flavor','אופי'],['piece','סמל']].map(([key,label])=>
               h('label',{key},label,h('input',{value:adminBotDraft[key]??'',onChange:e=>setAdminBotDraft({...adminBotDraft,[key]:key==='elo'||key==='tier'?Number(e.target.value):e.target.value})}))
             ),
             h('button',{className:'primary',onClick:saveAdminBot},'שמור שינויים')
           )
         ),
         h('div',{className:'panel'},
           h('h2',null,'סטטיסטיקה'),
           adminStats?h('pre',{className:'admin-stats'},JSON.stringify(adminStats,null,2)):h('p',{className:'muted'},'לחץ רענן סטטיסטיקה כדי לקרוא נתונים מהשרת.')
         )
       ),
       h('section',{className:'panel'},
         h('h2',null,'בקשות גישה'),
         h('p',{className:'muted'},'הנפק קוד חד־פעמי ומסור אותו למבקש. הקוד בתוקף ל־12 דקות מרגע ההנפקה.'),
         h('button',{onClick:loadAccessRequests},'רענן בקשות'),
         accessRequests.length===0?h('p',{className:'muted'},'אין בקשות ממתינות.'):h('div',{className:'admin-form'},accessRequests.map(req=>h('div',{key:req.id,className:'row'},h('strong',null,req.email),h('span',{className:'muted'},new Date(req.created_at).toLocaleString('he-IL')),issuedCodes[req.id]&&h('span',{className:'admin-chip'},`${issuedCodes[req.id].code} • עד ${new Date(issuedCodes[req.id].expiresAt).toLocaleTimeString('he-IL')}`),h('button',{className:'primary',onClick:()=>approveAccess(req.id)},'אשר + צור קוד'),h('button',{onClick:()=>dismissAccessRequest(req.id)},'דחה')))),
       ),
       h('section',{className:'panel'},
         h('h2',null,'שליטה במערכת'),
         h('p',{className:'muted'},'Admin משתמש באותו מוצר בדיוק כמו משתמש רגיל.'),
         h('div',{className:'row'},
           h('button',{onClick:()=>setPage('review')},'סקירה'),
           h('button',{onClick:()=>setPage('bots')},'בוטים'),
           h('button',{onClick:()=>setPage('adaptive')},'Adaptive'),
           h('a',{href:'/credits.html',target:'_blank'},'Credits')
         )
       )
     )
   );
 }


 return h('div',{className:'app-shell'},h('div',{className:'global-controls'},h(GlobalLanguageButton),h(GlobalAccountButton,{user:authUser,onOpen:()=>setAuthStage('account')})),
   h('header',{className:'topbar'},
     h(ProductBrand,{section:'Veyra Chess'}),
     drawer
   ),
   h('div',{className:'workspace vc-wide'},
     h('main',{className:'main'},
       h('section',{className:'hero-row'},
         h('div',null,h('h1',null,'מאמן שחמט'),h('p',null,'סקירה חכמה, Coach ובוטים במקום אחד.')),
         h('div',{className:'metric-ring'+(analysis?.summary?'':' metric-ring-empty')},h('b',null,analysis?.summary&&identity.side?(identity.side==='white'?analysis.summary.whiteAcc:analysis.summary.blackAcc):'—'),h('span',null,'Accuracy'))
       ),
       h('section',{className:'review-anchor',tabIndex:-1,ref:reviewAnchor,'aria-label':'לוח וניתוח'},
         h('button',{className:'primary',onClick:analyze,disabled:analyzing||!history.length},analyzing?'מנתח...':'נתח משחק'),
         analyzing&&h('progress',{max:history.length,value:reviewProgress.done,'aria-label':'התקדמות ניתוח'}),
         h('span',{role:'status'},status),
         history.length>0&&!analyzing&&!analysis&&!reviewProgress.failed&&h('small',null,'ממתין לניתוח'),
         (analyzing||reviewProgress.failed)&&analysis&&h('small',null,'מוצגות תוצאות הניתוח הקודם'),
         reviewProgress.failed&&h('small',null,`נכשל · נבדקו ${reviewProgress.done}/${history.length}`),
         analysis?.summary&&h('button',{onClick:()=>setSummaryOpen(true)},'סיכום Review')),
       h('section',{className:'board-and-coach'},
         h('div',{className:'board-col'},
           playerRow(playerSide==='white'?'black':'white'),
           h('div',{className:'board-wrap'},
             (coachActive?evaluated:currentA)&&h('div',{className:'review-meter','aria-hidden':true},
               h('div',{style:{height:currentWhiteChance+'%',top:playerSide==='black'?0:'auto',bottom:playerSide==='black'?'auto':0}})),
             h('div',{ref:boardRef,className:'board','data-position':visibleFen,role:'img','aria-label':'לוח · '+(visibleFen.split(' ')[1]==='w'?'תור לבן':'תור שחור')}),
             h('svg',{ref:overlayRef,className:'arrow-layer','data-hidden':hiddenMarks.join(' ')}),
             h('div',{className:'badge-layer'})
           ),
           playerRow(playerSide),
           h(ReviewArrowLegend,{hidden:hiddenMarks,toggle:k=>setHiddenMarks(items=>items.includes(k)?items.filter(x=>x!==k):[...items,k])}),
           coachActive&&h('div',{className:'review-play',dir:'rtl'},
             h('button',{onClick:()=>seek(0)},'להתחלה'),
             h('button',{className:'review-toggle',onClick:()=>setCoach(c=>c?{...c,step:c.step>=totalSteps?0:c.step,playing:!c.playing}:c)},coach.playing?'השהה':coach.step===totalSteps?'נגן שוב':'נגן'),
             h('bdi',null,coach.step+'/'+totalSteps),
             h('button',{onClick:()=>setCoach(null)},'סגור')),
           h('div',{className:'move-strip'},history.length
             ? history.slice(Math.max(0,selected-4),selected+5).map((m,i)=>{const mk=timelineMark(analysis?.moves?.[Math.max(0,selected-4)+i]?.classification); return h('button',{key:m.from+m.to+i,'aria-current':Math.max(0,selected-4)+i===selected?'step':undefined,onClick:()=>setSelected(Math.max(0,selected-4)+i),...(mk?{title:`${m.san} — ${mk.labelHe} / ${mk.labelEn}`,'aria-label':`${m.san} — ${mk.labelHe} / ${mk.labelEn}`,'data-mark':mk.tone}:{})},m.san,mk&&h('span',moveClassBadgeProps(mk.tone,{size:18,lang:getLang(),className:'strip-mark strip-mark-'+mk.tone,decorative:true})));})
             : h('span',{className:'muted'},'טען משחק כדי להתחיל')
           ),
           h('div',{className:'board-actions'},
             h('button',{onClick:()=>setPlayerSide(playerSide==='white'?'black':'white')},'הפוך לוח'),
             h('button',{onClick:()=>setSelected(Math.max(0,selected-1))},'←'),
             h('button',{onClick:()=>setSelected(Math.min(history.length-1,selected+1))},'→')
           )
         ),
         h('aside',{className:'coach-card'},
           analysis?.moves&&chartOpen&&h(ReviewChart,{history,rows:analysis.moves,selected,onSelect:selectReview,onActivate:enterReview}),
           h('div',{className:'coach-header'},
             h(Owl,{kind:owlKind,loading:coach?.loading,explaining:!!coach&&!coach.error,lang:getLang(),open:!coach&&canExplain?openCoach:null}),
             (coachActive?evaluated:currentA) && moveClassBadge(coachActive?evaluated.classification:currentClass,{size:32,lang:getLang(),className:'coach-classification-icon'}),
             h('div',null,h('b',null,coachActive?(activeStep?.san||'עמדת מוצא')+(evaluated?' · '+moveClassLabel(evaluated.classification,getLang()):''):outcome?.title||(currentA?currentClassLabel:'Coach')),h('small',null,coachActive?`הסבר · ${coach.step}/${totalSteps}`:currentMove?`מהלך ${selected+1} מתוך ${history.length}`:'טען משחק')),
             h('div',{className:'score-pill',dir:'auto',title:getLang()==='en'?'Engine evaluation from White’s perspective':'הערכת המנוע מנקודת המבט של הלבן'},coachActive?lineScore:outcome?.mate?'מט':outcome?.claim?'?':outcome?.kind==='draw'?'½–½':currentA?scoreText:'…')
           ),
           !coachActive&&currentMove&&h('div',{className:outcome?.kind?'review-outcome':'review-players','data-result':outcome?.kind,role:'status'},
             identity.side&&h('span',null,identity.side==='white'?'אני בלבן':'אני בשחור',currentMove.color===identity.side[0]?' · המסע שלי':' · מסע היריב'),
             outcome?.kind&&h('strong',null,outcome.title),outcome?.kind&&currentA&&h('span',null,currentClassLabel),
             !activeArchiveGame?.playerColor&&h('label',null,'שיחקתי ב',
               h('select',{value:identity.side||'',onChange:e=>setPerspective({history,side:e.target.value})},
                 h('option',{value:''},'בחירת צבע'),h('option',{value:'white'},'לבן'),h('option',{value:'black'},'שחור')))),
           !coachActive&&currentA?.sacrifice&&h('div',{className:'coach-sacrifice'},sacrificeBadge(currentA,getLang())),
           h('p',{className:'coach-copy'},coachActive?(activeStep?.san.includes('#')?'מט. אין מסע חוקי שמציל את המלך.':coachActive.captions?.[coach.step-1]?.text||'עמדת מוצא'):hebrewWithMoves(replyMate ? (getLang()==='he' ? `המהלך מאפשר מט מיידי עם ${replyMate}. ${coachCopy}` : `This allows checkmate with ${replyMate}. ${coachCopy}`) : coachCopy)),
           !coachActive?h('div',{className:'review-primary'},
             canExplain&&h('button',{className:'coach-why',onClick:openCoach,disabled:!!coach?.loading,'data-coach-why':'1'},coach?.loading?'מחשב…':'הסבר'),
             currentA?.bestUci&&h('button',{onClick:()=>openCoach('best'),disabled:!!coach?.loading},'הטוב ביותר'),
             h('button',{disabled:selected>=history.length-1,onClick:()=>setSelected(selected+1)},'הבא')):
           h('div',null,
             coach.exReply&&h('div',{className:'review-primary'},
               h('button',{'aria-pressed':coach.line==='reply',onClick:()=>switchLine('reply')},'המסע ששוחק'),
               h('button',{'aria-pressed':coach.line==='best',onClick:()=>switchLine('best')},'המסע המומלץ')),
             h('div',{className:'review-primary'},
               h('button',{onClick:()=>seek(coach.step-1),disabled:!coach.step},'הקודם'),
               h('button',{onClick:()=>seek(coach.step+1),disabled:coach.step>=totalSteps},'הבא'),
               h('button',{onClick:()=>setCoach(null)},'הבנתי ✓'))),
           analysis?.moves&&!chartOpen&&!coachActive&&h('div',{className:'chart-return'},
             h('button',{onClick:()=>setChartOpen(true)},'חזרה לציר ההערכה'),
             h('nav',{dir:'ltr','aria-label':'מסעים סמוכים'},history.slice(Math.max(0,selected-2),selected+3).map((m,j)=>{
               const i=Math.max(0,selected-2)+j;
               return h('button',{key:i,'aria-current':i===selected?'step':undefined,onClick:()=>selectReview(i)},reviewPoint(m,analysis.moves[i],i).turn);
             }))),
           coachActive&&h('div',{className:'review-path',dir:'ltr'},coachActive.steps.map((s,i)=>
             h('button',{key:i,'aria-current':coach.step===i+1?'step':undefined,onClick:()=>seek(i+1)},s.san))),
           !coachActive && currentMove && currentA?.bestUci && h(MoveDetails,{key:selected,fen:currentMove.before||positionAfterPly(history,selected-1).fen(),played:currentMove.from+currentMove.to+(currentMove.promotion||''),result:currentA}),
           !coachActive&&currentA&&currentMove?.before&&!outcome?.kind&&h(TrapCheck,{key:selected+currentMove.before+currentMove.san,
             known:trapRows?.[selected],save:row=>setTrapReview({analysis,rows:{...trapRows,[selected]:row}}),Chess,ask:askEngine,fen:currentMove.before,played:currentMove.from+currentMove.to+(currentMove.promotion||'')}),
           !coachActive && drills.length>0 && h('button',{className:'primary',onClick:()=>setPracticing(true)},(getLang()==='en'?'Practice my mistakes':'תרגול הטעויות שלי')+' ('+drills.length+')'),
           timing&&h('p',{className:'coach-timing'},timing),
           (coachActive?evaluated:currentA)&&h('div',{className:'eval-panel','aria-label':'הערכת לבן'},h('small',null,'לבן'),h('div',{className:'eval-bar-v'},h('div',{className:'eval-fill-v',style:{height:`${currentWhiteChance}%`}})),h('span',null,`${currentWhiteChance.toFixed(1)}%`)),
           h('details',{className:'position-data'},h('summary',null,'FEN'),h(FenBox,{fen:visibleFen})),
           h('details',{className:'review-tools'},h('summary',null,'כלי ניתוח'),h('div',{className:'coach-buttons'},
             h('button',{onClick:()=>{setCoach(null);setExplainMode('threat');setStatus(currentA?.afterBestUci?'אדום מסמן שח או לכידה בתגובת המנוע.':'אין תגובת מנוע זמינה למסע הזה.')}},'הסבר איום'),
             currentMove&&calcFen&&h('button',{className:'coach-ahead',disabled:!!coach?.loading,onClick:()=>calculateAhead(calcFen)},coach?.loading?'מחשב…':calcLabel),
             coachEnabled&&analysis?.moves?.length&&h('button',{className:'coach-summary-btn',onClick:openCoachSummary,'data-coach-summary-open':'1'},'סיכום המאמן')
           )),
           coach&&h('div',{className:'review-variants'},
             h('button',{onClick:()=>setCoach(null)},'חזרה למסע המקורי'),
             coachActive&&!coach.variants&&h('button',{onClick:()=>explore(coachActive.steps[0].fenBefore)},'חשב וריאנטים לעומק'),
             coach.variants?.map(v=>h('button',{key:v.ex.bestSan,'aria-pressed':coach.ex===v.ex,onClick:()=>setCoach({...coach,ex:v.ex,step:1,playing:false})},v.ex.bestSan,' · עומק ',v.depth))),
           coach&&h('details',{className:'explanation-details',open:!coachActive},h('summary',null,coachActive?'פירוט המסעים וההסבר':coach.loading?'מחשב המשך…':'הסבר'),h(CoachExplainPanel,{ex:coachActive,step:coach.step,loading:coach.loading,error:coach.error,
             title:coach.continuation?'המשך אפשרי לפי המנוע':coach.line==='reply'&&coach.exReply?['מה קורה אחרי ',h('bdi',{dir:'ltr',key:'r'},coach.exReply.bestSan)]:coach.good?['מה עשית טוב ב-',h('bdi',{dir:'ltr',key:'g'},coach.good.moveLabel)]:undefined,
             captions:coachActive?.captions,lineLabel:coach.line==='reply'&&coach.exReply?'המשך אפשרי אחרי המסע ששוחק':coach.diag?'המשך אפשרי אחרי המסע המומלץ':'המשך אפשרי לפי המנוע',
             mistake:coach.diag?h(CoachMistake,{diag:coach.diag,line:coach.line||'best',hasReply:!!coach.exReply,onLine:switchLine}):coach.good?h(CoachGood,{diag:coach.good}):null,
             onStep:seek,onClose:()=>setCoach(null)})),

           coachSummary&&h(CoachSummary,{state:coachSummary,onPick:(ply)=>setSelected(ply),onClose:()=>setCoachSummary(null)}),
           !coachActive&&analysis?.moves?.[selected]?.classification && h('div',{className:'classification-note'},`${getLang()==='en'?'Classification':'סיווג'}: ${currentClassLabel}`),
           !coachActive&&h(OpeningTrapCard,{history,selected})
         )
       ),
       h('section',{className:'import-grid'},
         h('div',{className:'panel'},
           h('h2',null,'PGN'),
           h('textarea',{value:pgn,onChange:e=>setPgn(e.target.value),placeholder:'הדבק PGN כאן'}),
           h('div',{className:'row'},h('input',{type:'file',accept:'.pgn,text/plain',onChange:e=>{const f=e.target.files?.[0]; if(f)f.text().then(setPgn).catch(()=>setStatus('קריאת הקובץ נכשלה.'));}})),
           h('div',{className:'row'},h('button',{className:'primary',onClick:loadPgn},'טען משחק'))
         ),
         h('div',{className:'panel archive-saved-panel'},
           h('h2',null,'המשחקים השמורים שלי'),
           authUser&&h('div',{className:'game-list'},savedGames.length?savedGames.map(g=>h('button',{key:g.id,onClick:()=>openSavedGame(g.id)},String(g.meta?.white||'White')+' vs '+String(g.meta?.black||'Black')+' • '+String((g.created_at||'').slice(0,10)))):h('small',{className:'muted'},'עדיין אין משחקים שמורים. כל משחק שתטען יישמר כאן.')),
           !authUser&&h('small',{className:'muted'},'התחבר לחשבון כדי לראות משחקים שמורים.')
         )
       ),
       moments&&h(DecisiveMomentsPanel,{moments,selected,onPick:i=>selectReview(i,true),lang:getLang()}),
       h('section',{className:'panel'},
         h('div',{className:'panel-title'},h('h2',null,'מהלכים')),
         // The coach's filter: every move, or only what the player did well (marked ✓, ! for the only move, !! for a brilliant one).
         coachEnabled&&analysis?.moves?.length&&h('div',{className:'coach-move-filter',role:'group','aria-label':'אילו מהלכים להראות'},
           h('button',{className:moveFilter==='all'?'active':'','aria-pressed':moveFilter==='all',onClick:()=>setMoveFilter('all'),'data-coach-filter':'all'},'כל המהלכים'),
           h('button',{className:moveFilter==='good'?'active':'','aria-pressed':moveFilter==='good',onClick:()=>{setMoveFilter('good'); if(!goodScan) scanGoodMoves();},'data-coach-filter':'good'},'מה עשיתי טוב',goodScan&&!goodScan.loading?` (${Object.keys(goodScan.items).length})`:''),
           goodScan?.loading&&h('small',{className:'muted'},`המאמן מחפש את המהלכים הטובים שלך: ${goodScan.done} מתוך ${goodScan.total}…`),
           moveFilter==='good'&&goodScan&&!goodScan.loading&&!Object.keys(goodScan.items).length&&h('small',{className:'muted'},'המאמן לא מצא במשחק הזה מהלך שבולט במיוחד לטובה.')),
         h('div',{className:'moves-list'},history.map((m,i)=>{
           const a=analysis?.moves?.[i]; const good=goodScan?.items?.[i];
           if(moveFilter==='good'&&!good) return null;
           return h('button',{key:i,className:'move-item '+(i===selected?'selected':'')+(decisiveSet.has(i)?' decisive':'')+(good?' coach-good-move':''),'aria-current':selected===i?'step':undefined,onClick:()=>selectReview(i,true),...(good?{'data-coach-good':good.category,title:good.label}:{})},
             good&&h('span',{className:'coach-good-mark','aria-label':good.label},good.mark),
             h('span',{className:'move-label'},h('span',null,`${i%2===0?Math.floor(i/2)+1+'.':'...'} ${m.san}`),moveClocks[i]&&h('small',{className:'move-clock'},'⏱ '+moveClocks[i])),
             a?.sacrifice&&sacrificeBadge(a,getLang()),
             trapMoveMark(history,i),
             trapRows?.[i]?.result&&trickyBadge(22,getLang()),
             a&&moveClassBadge(a.classification||'good',{size:22,lang:getLang(),className:'mini-badge classification-icon'})
           );
         }))
       )
       ,h('section',{className:'panel legal-links'},h('div',{className:'support-strip'},h('b',null,'תמיכה: '),h('a',{href:'mailto:'+SUPPORT_EMAIL},SUPPORT_EMAIL)),h('span',{className:'muted'},'Preview policies'),h('div',{className:'row'},h('a',{href:'/legal/terms.html',target:'_blank'},'תנאי שימוש'),h('a',{href:'/legal/privacy.html',target:'_blank'},'פרטיות'),h('a',{href:'/legal/cookies.html',target:'_blank'},'Cookies'),h('a',{href:'/legal/refunds.html',target:'_blank'},'ביטולים והחזרים'),h('a',{href:'/legal/accessibility.html',target:'_blank'},'נגישות'),h('a',{href:'/credits.html',target:'_blank'},'Credits'),h('a',{href:'/download.html',target:'_blank'},'Windows'),h('a',{href:'mailto:'+SUPPORT_EMAIL},SUPPORT_EMAIL)))
     )
   )
   ,practicing && drills.length>0 && h(InstantPractice,{items:drills,onClose:()=>setPracticing(false)})
   ,summaryOpen && analysis?.summary && h(SummaryModal,{data:analysis.summary,history,rowsData:analysis.moves,selected,headers,playerSide:identity.side,onSelect:i=>selectReview(i),onActivate:enterReview,onBoard:()=>{setSummaryOpen(false);focusBoard();},onClose:()=>setSummaryOpen(false),onSelectCategory:(key)=>{const idx=(analysis?.moves||[]).findIndex(m=>m.classification===key); if(idx>=0){selectReview(idx,true);setSummaryOpen(false);}}})
 );
}

function SummaryModal({data,onClose,onSelectCategory,playerSide,headers,history,rowsData,selected,onSelect,onActivate,onBoard}){
  const dialog=useRef(null);
  React.useLayoutEffect(()=>{const d=dialog.current;const opener=document.activeElement as HTMLElement;d.showModal();return()=>{d.close();opener?.focus({preventScroll:true});};},[]);
  const name=(key)=>[key==='White'?'לבן':'שחור',headers[key]!=='?'&&headers[key],playerSide===key.toLowerCase()&&'אני'].filter(Boolean).join(' · ');
  const first=playerSide==='black'?'Black':'White';
  playerSide=first.toLowerCase();
  const rows=['brilliant','great','best','excellent','good','book','forced','inaccuracy','mistake','miss','blunder'];
  const mine=playerSide==='white'?data.counts.white:data.counts.black; const opp=playerSide==='white'?data.counts.black:data.counts.white;
  const mineAcc=playerSide==='white'?data.whiteAcc:data.blackAcc; const oppAcc=playerSide==='white'?data.blackAcc:data.whiteAcc;
  const mineRating=playerSide==='white'?data.whiteRating:data.blackRating; const oppRating=playerSide==='white'?data.blackRating:data.whiteRating;
  return h('dialog',{ref:dialog,className:'summary-modal review-summary','aria-labelledby':'review-heading',onCancel:onClose},
      h('div',{className:'summary-head'},h('h2',{id:'review-heading'},'סיכום Review'),h('button',{onClick:onClose},'סגור')),
      h(ReviewChart,{history,rows:rowsData,selected,onSelect,onActivate}),
      h('button',{className:'primary',onClick:onBoard},'הצג על הלוח'),
      h('p',null,'אומדן למשחק יחיד לפי טבלת המרה של הדיוק בלבד. הוא עשוי להשתנות מאוד בין משחקים. אין כאן כיול לדירוג החשבון, לקצב המשחק או לרמת היריב.'),
      h('div',{className:'summary-columns'},
        h('div',null,h('bdi',null,name(first)),h('div',{className:'summary-stat'},`Accuracy: ${mineAcc.toFixed(1)}`),h('div',{className:'summary-stat'},`אומדן ≈ ${mineRating}`)),
        h('div',null,h('bdi',null,name(first==='White'?'Black':'White')),h('div',{className:'summary-stat'},`Accuracy: ${oppAcc.toFixed(1)}`),h('div',{className:'summary-stat'},`אומדן ≈ ${oppRating}`))
      ),
      h('div',{className:'summary-rows'},rows.map(k=>
        h('button',{key:k,disabled:!mine[k]&&!opp[k],onClick:()=>onSelectCategory(k)},moveClassBadge(k,{size:24,lang:getLang(),className:'summary-class-badge'}),h('span',{className:'summary-label'},moveClassLabel(k,getLang())),h('span',{className:'summary-count'},`${mine[k]||0} / ${opp[k]||0}`))
      ))
  );
}

function palette(i){const p=['var(--canvas)','var(--canvas-parchment)','var(--surface-pearl)']; return p[i%p.length];}

// Error boundaries must be class components (no hook equivalent in React 18).
class AppErrorBoundary extends React.Component {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  componentDidCatch(error,info){console.error('Veyra render error:',error,info);}
  render(){
    if(!this.state.failed) return this.props.children;
    const en=getLang()==='en';
    return h('div',{className:'app-shell auth-shell'},h('main',{className:'content auth-page'},h('section',{className:'auth-card center'},h('h1',null,en?'Something went wrong':'משהו השתבש'),h('p',null,en?'Veyra hit an unexpected error. Reload the page to continue.':'Veyra נתקלה בשגיאה לא צפויה. טען מחדש את הדף כדי להמשיך.'),h('button',{className:'primary',onClick:()=>window.location.reload()},en?'Reload':'טען מחדש'))));
  }
}

function boot(){ ReactDOM.render(h(AppErrorBoundary,null,h(App)),document.getElementById('root')); }
boot();
