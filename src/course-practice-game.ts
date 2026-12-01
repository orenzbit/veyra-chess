import type { UserEvolutionState } from './evolution-store.js';

interface PracticeContext {
  evolutionState?: UserEvolutionState | null;
  userId?: string;
  monthlyOwnerId?: string;
  courseLaunchContext: {current: {page: string; uid?: string; lesson?: string}};
  launchCustomBotGame: (opponent: any, start: any, side: string, coach: boolean, source: string) => void;
}

export async function launchCoursePractice(context: PracticeContext, teacher: any, startFen: string, side: string) {
  const { evolutionState, userId, monthlyOwnerId, courseLaunchContext, launchCustomBotGame } = context;
  const pin = evolutionState?.inProgressLesson;
  if (!userId || !pin || evolutionState.userId !== userId) return;
  const saved = pin.courseBotGame;
  let opponent = saved?.teacherSnapshot || teacher;
  const resumePlus = saved?.teacherId?.startsWith('oren-plus-');
  const startPlus = !saved && monthlyOwnerId === userId && pin.lessonSnapshot?.originKind === 'recurring-weakness';
  if (resumePlus || startPlus) {
    const version = resumePlus ? saved.teacherVersion : 'active';
    try {
      const response = await fetch('/api/private-monthly?month=' + encodeURIComponent(version), {credentials:'same-origin'});
      if (!response.ok) throw new Error('Monthly opponent unavailable');
      const snapshot = await response.json();
      if (!snapshot.isAdaptivePersonalBot || (resumePlus && snapshot.version !== version)) throw new Error('Invalid opponent version');
      opponent = { ...snapshot, ownerUserId:userId, id:'oren-plus-' + snapshot.version, isOrenPlus:true, name:'אורן Plus · ' + snapshot.version };
    } catch {
      if (resumePlus) throw new Error('טעינת גרסת האימון השמורה נכשלה. אפשר לנסות שוב.');
    }
    const current = courseLaunchContext.current;
    if (current.page !== 'courses' || current.uid !== userId || current.lesson !== pin.lessonId) return;
  }
  const start = {
    baseFen: saved?.baseFen || startFen,
    moves: saved?.moves.map(move => move.san) || [],
    fen: saved?.reachedFen || startFen,
    reviewable: false,
  };
  launchCustomBotGame(opponent, {ownerId:userId, lessonId:pin.lessonId, start, level:2}, saved?.playerSide || side, true, 'courses');
}

export function saveCourseGamePosition(state: UserEvolutionState, botStart, game, playerSide: 'white' | 'black', teacher) {
  const pin = state.inProgressLesson;
  const reachedFen = game.fen();
  if (!pin || pin.lessonId !== botStart.lessonId || pin.courseBotGame?.reachedFen === reachedFen) return state;
  const moves = game.history({verbose:true}).map(({from, to, san, color, promotion}) => ({from, to, san, color, promotion}));
  const courseBotGame = { baseFen: botStart.start.baseFen, reachedFen, moves, turn: game.turn(), playerSide,
    teacherId: teacher.id, teacherVersion: teacher.version || 'catalog', teacherSnapshot: teacher.isOrenPlus ? undefined : teacher };
  return { ...state, inProgressLesson: { ...pin, courseBotGame, savedAt: new Date().toISOString() } };
}
