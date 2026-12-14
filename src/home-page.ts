import { getLang } from './i18n.js';

const h = React.createElement;
const useState = React.useState as <T>(value: T) => [T, (next: T | ((previous: T) => T)) => void];
const useEffect = React.useEffect as (effect: () => void | (() => void), deps: unknown[]) => void;
const useRef = React.useRef as <T>(value: T) => { current: T };

export type HomeDestination = 'archive' | 'review' | 'dna' | 'bots' | 'legends' | 'puzzles' | 'openings' | 'daily-streak';
type HomeBoard = { setPosition: (fen: string, animated?: boolean) => void | Promise<unknown>; destroy: () => void };
export type HomeBoardFactory = (element: HTMLDivElement, fen: string) => HomeBoard;
const POSITIONS = {
  played: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R',
  alternative: 'r1bqkbnr/pppp1ppp/2n5/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R',
};

function SampleBoard({ position, createBoard, label }: { position: string; createBoard: HomeBoardFactory; label: string }) {
  const host = useRef<HTMLDivElement | null>(null);
  const board = useRef<HomeBoard | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!host.current) return;
    try { board.current = createBoard(host.current, position); }
    catch (error) { console.error('Homepage board could not load', error); setFailed(true); }
    return () => { board.current?.destroy(); board.current = null; };
  }, [createBoard]);
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => board.current?.setPosition(position, false)).catch(error => {
      if (active) { console.error('Homepage position could not update', error); setFailed(true); }
    });
    return () => { active = false; };
  }, [position]);
  return h('div', { className: 'ch-board', ref: host, role: 'img', 'aria-label': label },
    failed && h('p', { role: 'alert' }, getLang() === 'he' ? 'לא ניתן להציג את לוח הדוגמה.' : 'The sample board could not be displayed.'));
}

export function HomePage({ signedIn, onSignIn, onNavigate, createBoard, Brand, LangButton, dailyReview, dailyReviewConfigured, onRunDailyReview, onOpenDailyReview }: {
  signedIn: boolean; onSignIn: () => void; onNavigate: (page: HomeDestination) => void;
  createBoard: HomeBoardFactory; Brand: typeof React.Component; LangButton: typeof React.Component;
  dailyReview?: any; dailyReviewConfigured?: boolean; onRunDailyReview?: () => void; onOpenDailyReview?: (game: any) => void;
}) {
  const [language, setLanguage] = useState(getLang());
  const [choice, setChoice] = useState<'played' | 'alternative'>('played');
  const [reduced, setReduced] = useState(false);
  const heroBoard = useRef<HTMLDivElement | null>(null);
  const text = (he: string, en: string) => language === 'he' ? he : en;
  const open = (page: HomeDestination) => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    if (signedIn) onNavigate(page); else onSignIn();
  };
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }); }, []);
  useEffect(() => {
    const update = () => setLanguage(getLang());
    window.addEventListener('tabia-language-change', update);
    return () => window.removeEventListener('tabia-language-change', update);
  }, []);
  useEffect(() => {
    const preference = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const draw = () => {
      frame = 0;
      if (heroBoard.current) heroBoard.current.style.rotate = `${reduced || preference.matches ? 0 : Math.min(1, Math.max(0, scrollY / 650)) * 9}deg`;
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(draw); };
    draw();
    window.addEventListener('scroll', schedule, { passive: true });
    preference.addEventListener('change', schedule);
    return () => { cancelAnimationFrame(frame); window.removeEventListener('scroll', schedule); preference.removeEventListener('change', schedule); };
  }, [reduced]);
  const link = (page: HomeDestination, he: string, en: string, className = 'ch-button ch-ghost') =>
    h('button', { className, onClick: () => open(page), 'data-home-destination': page }, text(he, en));
  const dailyProgress = dailyReview?.progress || {};
  const dailyProgressPct = dailyProgress.total ? Math.max(0, Math.min(100, Math.round(((Number(dailyProgress.done || 0) + (Number(dailyProgress.totalMoves) > 0 ? Number(dailyProgress.move || 0) / Number(dailyProgress.totalMoves) : 0)) / Number(dailyProgress.total)) * 100))) : 0;
  return h('div', { className: 'cinematic-home', dir: language === 'he' ? 'rtl' : 'ltr', 'data-reduced': String(reduced) },
    h('a', { className: 'ch-skip', href: '#home-content' }, text('דלג לתוכן', 'Skip to content')),
    h('aside', { className: 'ch-sidebar', 'aria-label': text('ניווט ראשי', 'Main navigation') },
      h('a', { className: 'ch-mark', href: '#home-content', 'aria-label': 'Veyra Home' }, 'v.'),
      h('nav', null,
        h('a', { className: 'ch-side-link', href: '#home-content', 'aria-current': 'page' }, text('בית', 'Home')),
        link('archive', 'ארכיון', 'Archive', 'ch-side-link'),
        link('review', 'סקירה', 'Review', 'ch-side-link'),
        link('dna', 'Chess DNA', 'Chess DNA', 'ch-side-link')),
      h('span', { className: 'ch-side-foot' }, 'YOUR NEXT MOVE')),
    h('div', { className: 'ch-shell' },
      h('header', { className: 'ch-topbar' },
        h(Brand, { section: 'Veyra Chess' }),
        h('div', { className: 'ch-top-actions' },
          h('button', { className: 'ch-motion', 'aria-pressed': reduced, onClick: () => setReduced(value => !value) }, text('הפחתת תנועה', 'Reduce motion')),
          h(LangButton),
          signedIn ? link('archive', 'המשחקים שלי', 'My games', 'ch-button ch-accent') :
            h('button', { className: 'ch-button ch-accent', onClick: onSignIn, 'data-home-auth': true }, text('כניסה / הרשמה', 'Sign in / Sign up')))),
      h('main', { id: 'home-content', tabIndex: -1 },
        h('section', { className: 'ch-hero' },
          h('div', { className: 'ch-eyebrow' }, 'YOUR GAME. YOUR NEXT MOVE.'),
          h('h1', null, text('לא רק לדעת שטעית.', 'More than a mistake.'), h('br'), h('span', null, text('למצוא את הצעד הבא.', 'Find your next move.'))),
          h('p', { className: 'ch-lead' }, text('המשחקים שלך. האפשרויות שלא ניסית. והתמונה שמתחילה להתבהר. מרחב אחד לניתוח, חקירה ואימון.', "Your games. The moves you haven't explored. A clearer picture of your chess. One place to review, explore and train.")),
          h('div', { className: 'ch-hero-buttons' },
            h('a', { className: 'ch-button ch-accent', href: '#home-review-demo' }, text('לראות את הרעיון בפעולה', 'Explore the concept'), ' ↗'),
            link('dna', 'לגלות את Chess DNA', 'Discover Chess DNA')),
          h('div', { className: 'ch-hero-art', 'aria-hidden': true },
            h('div', { className: 'ch-hero-board', ref: heroBoard }, h(SampleBoard, { position: POSITIONS.played, createBoard, label: 'Italian Game' })),
            h('span', { className: 'ch-art-note' }, text('אותו לוח. נקודת מבט חדשה.', 'The same board. A new perspective.'))),
          h('a', { className: 'ch-scroll-cue', href: '#home-why' }, text('גוללים כדי לראות מעבר לציון', 'Scroll beyond the score'), ' ↓')),
        signedIn && h('section', { className: 'ch-section ch-daily-review', 'data-daily-review': true, 'aria-live': 'polite' },
          h('div', { className: 'ch-daily-heading' },
            h('div', { className: 'ch-eyebrow' }, 'DAILY MASTER REVIEW'),
            h('h2', null, text('משחקי האתמול שלך', 'Your games from yesterday')),
            h('p', { className: 'ch-intro' }, text('Veyra בוחרת את המשחקים האיכותיים ביותר שלך, מנתחת אותם ומחזירה אותך ללוח עם הציונים והמהלכים החשובים.', 'Veyra selects your strongest games, analyses them and brings you back to the board with scores and key moments.'))
          ),
          dailyReview?.status === 'running' && h('div', { className: 'ch-daily-progress' },
            h('p', null, dailyReview.progress?.total
              ? text(`מנתחים משחק ${Math.min(dailyReview.progress.done + 1, dailyReview.progress.total)} מתוך ${dailyReview.progress.total}${dailyReview.progress.game ? ' · ' + dailyReview.progress.game : ''}${dailyReview.progress.totalMoves ? ' · מסע ' + dailyReview.progress.move + '/' + dailyReview.progress.totalMoves : ''}`,
                  `Analysing game ${Math.min(dailyReview.progress.done + 1, dailyReview.progress.total)} of ${dailyReview.progress.total}${dailyReview.progress.game ? ' · ' + dailyReview.progress.game : ''}${dailyReview.progress.totalMoves ? ' · move ' + dailyReview.progress.move + '/' + dailyReview.progress.totalMoves : ''}`)
              : text('טוענים את המשחקים מאתמול…', 'Loading yesterday’s games…')),
            h('div', { className: 'ch-daily-progress-track' }, h('span', { style: { width: dailyProgressPct + '%' } }))
          ),
          dailyReview?.status === 'complete' && h('p', { className: 'ch-daily-status' },
            text(`הניתוח הושלם. נבחרו ${dailyReview.games?.length || 0} משחקים מתוך ${dailyReview.totalYesterday || 0} ששיחקת אתמול.`,
                 `Analysis complete. Selected ${dailyReview.games?.length || 0} games from ${dailyReview.totalYesterday || 0} played yesterday.`)),
          dailyReview?.status === 'partial' && h('p', { className: 'ch-daily-status is-warning' },
            text(`הניתוח חלקי: ${dailyReview.analyzedCount || 0} מתוך ${dailyReview.totalCandidates || 0} משחקים נותחו. הציונים מבוססים רק על משחקים שהניתוח שלהם הושלם.`,
                 `Partial analysis: ${dailyReview.analyzedCount || 0} of ${dailyReview.totalCandidates || 0} games were analysed. Scores use only completed analyses.`)),
          dailyReview?.warning && h('p', { className: 'ch-daily-status is-warning' }, dailyReview.warning),
          dailyReview?.truncated && h('p', { className: 'ch-daily-status is-warning' },
            text(`נבדקו רק ${dailyReview.maxGames || 8} מתוך ${dailyReview.totalCandidates || 0} משחקים כדי להגביל את זמן הניתוח.`,
                 `Only ${dailyReview.maxGames || 8} of ${dailyReview.totalCandidates || 0} games were analysed to limit processing time.`)),
          dailyReview?.skippedUnknownSide > 0 && h('p', { className: 'ch-daily-status is-warning' },
            text(`${dailyReview.skippedUnknownSide} משחקים לא נכללו כי לא זוהה בהם הצד שלך בוודאות.`,
                 `${dailyReview.skippedUnknownSide} games were excluded because your side could not be identified reliably.`)),
          dailyReview?.skippedShortGames > 0 && h('p', { className: 'ch-daily-status is-warning' },
            text(`${dailyReview.skippedShortGames} משחקים קצרים הוחרגו כדי לא לתת להם ציון מטעה.`,
                 `${dailyReview.skippedShortGames} short games were excluded to avoid misleading scores.`)),
          dailyReview?.failedCount > 0 && h('p', { className: 'ch-daily-status is-warning' },
            text(`${dailyReview.failedCount} ניתוחים לא הושלמו ולא קיבלו ציון.`,
                 `${dailyReview.failedCount} analyses did not complete and received no score.`)),
          dailyReview?.status === 'empty' && h('div', { className: 'ch-daily-empty' },
            text('לא נמצאו משחקים מאתמול עם חותמת זמן אמינה בהיסטוריה שנטענה.', 'No games with a reliable timestamp from yesterday were found in the loaded history.')),
          dailyReview?.status === 'no-eligible-games' && h('div', { className: 'ch-daily-empty' },
            text('המשחקים מאתמול היו קצרים מדי לדירוג אמין. נדרש משחק עם לפחות 9 מסעים מלאים.', 'Yesterday’s games were too short for a reliable ranking. A game needs at least 9 full moves.')),
          dailyReview?.status === 'identity-unavailable' && h('div', { className: 'ch-daily-empty' },
            text('נמצאו משחקים, אבל לא הצלחנו לזהות בוודאות איזה צד שיחקת. לא נציג ציונים לא מאומתים.', 'Games were found, but we could not reliably identify your side. Unverified scores are not shown.')),
          dailyReview?.status === 'error' && h('div', { className: 'ch-daily-empty', role: 'alert' },
            text('הניתוח לא הושלם: ' + (dailyReview.error || 'שגיאה לא ידועה'), 'Analysis did not complete: ' + (dailyReview.error || 'Unknown error'))),
          dailyReview?.games?.length > 0 && h('div', { className: 'ch-daily-grid' },
            dailyReview.games.map((game: any, index: number) => {
              const result = game.result === 'win' ? text('ניצחון', 'Win') : game.result === 'loss' ? text('הפסד', 'Loss') : game.result === 'draw' ? text('תיקו', 'Draw') : text('לא ידוע', 'Unknown');
              const resultClass = game.result === 'win' ? 'win' : game.result === 'loss' ? 'loss' : 'draw';
              const rating = game.rating != null && Number.isFinite(Number(game.rating)) ? String(game.rating) : '—';
              const accuracy = Number.isFinite(Number(game.accuracy)) ? Number(game.accuracy).toFixed(1) + '%' : '—';
              const moments = Array.isArray(game.decisiveMoments) ? game.decisiveMoments.length : 0;
              return h('article', { key: game.id, className: 'ch-daily-game' },
                h('div', { className: 'ch-daily-game-top' },
                  h('span', { className: 'ch-daily-rank' }, String(index + 1).padStart(2, '0')),
                  h('span', { className: 'ch-daily-result ' + resultClass }, result)),
                h('h3', null, game.opponent || text('יריב לא ידוע', 'Unknown opponent')),
                h('p', { className: 'ch-daily-opening' }, game.opening || text('פתיחה לא זוהתה', 'Opening not identified')),
                h('div', { className: 'ch-daily-metrics' },
                  h('div', null, h('strong', null, accuracy), h('span', null, 'Accuracy')),
                  h('div', null, h('strong', null, rating), h('span', null, text('הערכת Veyra', 'Veyra estimate'))),
                  h('div', null, h('strong', null, String(game.moveCount || 0)), h('span', null, text('מהלכים', 'moves')))),
                h('p', { className: 'ch-daily-note' }, text(`${moments} רגעים מכריעים · ${game.seriousErrors || 0} נקודות שגיאה משוקללות`,
                  `${moments} decisive moments · ${game.seriousErrors || 0} weighted error points`)),
                h('button', { className: 'ch-button ch-ghost', onClick: () => onOpenDailyReview?.(game), disabled: !onOpenDailyReview },
                  text('פתח לוח וניתוח', 'Open board & review'))
              );
            })
          ),
          !dailyReviewConfigured && h('div', { className: 'ch-daily-empty' },
            text('כדי להתחיל, חבר את שם המשתמש שלך ב־Chess.com או ב־Lichess דרך ארכיון המשחקים.', 'To get started, connect your Chess.com or Lichess username in the game archive.')),
          dailyReviewConfigured && !dailyReview && h('div', { className: 'ch-daily-empty' },
            text('הבדיקה היומית תתחיל אוטומטית לאחר טעינת החשבון.', 'The daily check will start automatically after your account loads.')),
          dailyReview?.storageWarning && h('p', { className: 'ch-daily-status is-warning' },
            text('התוצאות זמינות כעת, אך הדפדפן לא הצליח לשמור אותן למועד מאוחר יותר.', 'Results are available now, but the browser could not save them for later.')),
          h('div', { className: 'ch-daily-actions' },
            h('button', { className: 'ch-button ch-accent', onClick: () => dailyReviewConfigured ? onRunDailyReview?.() : open('archive'), disabled: dailyReview?.status === 'running' },
              text(dailyReviewConfigured ? 'נתח מחדש את משחקי אתמול' : 'חיבור חשבון משחקים', dailyReviewConfigured ? 'Re-analyse yesterday’s games' : 'Connect a chess account')),
            h('button', { className: 'ch-button ch-ghost', onClick: () => open('archive') }, text('לארכיון המשחקים', 'Open game archive'))
          ),
          h('p', { className: 'ch-note' }, text('הבחירה מבוססת על ה־Accuracy של הצד שלך, עם שובר שוויון לפי טעויות חמורות למהלך. ניצחון או הפסד לא מעניקים בונוס. הערכת Veyra היא מדד פנימי, לא דירוג FIDE.', 'Selection uses your side’s engine Accuracy, with serious errors per move as a tie-breaker. Wins and losses do not earn a bonus. Veyra’s estimate is an internal metric, not a FIDE rating.'))
        ),
        h('section', { className: 'ch-section', id: 'home-why' },
          h('div', { className: 'ch-eyebrow' }, 'BEYOND THE SCORE'),
          h('h2', null, text('המשחק נגמר.', 'The game ends.'), h('br'), text('החקירה רק מתחילה.', 'The exploration begins.')),
          h('p', { className: 'ch-intro' }, text('ציון יכול לסכם משחק. כאן יש לך מרחב לבדוק אותו — בקצב שלך, עם השאלות שלך.', 'A score can summarise a game. Here you have room to explore it — at your pace, with your own questions.')),
          h('div', { className: 'ch-principles' },
            h('article', null, h('span', { className: 'ch-index' }, '01 / BRING YOUR GAME'), h('h3', null, text('המשחקים שלך, במקום אחד', 'Bring your own games')), h('p', null, text('ייבוא מ־Chess.com, מ־Lichess או מ־PGN. נקודת ההתחלה היא השחמט שכבר שיחקת.', 'Import from Chess.com, Lichess or PGN. Start with the chess you already play.'))),
            h('article', null, h('span', { className: 'ch-index' }, '02 / ASK WHAT IF'), h('h3', null, text('לא לעצור ב״מהלך שגוי״', "Don't stop at “mistake”")), h('p', null, text('עבור בין המסעים ופתח את הסברי המאמן למהלך ולאיום. חקירת הסתעפויות מתקדמת היא כיוון לפיתוח, לא יכולת שהדוגמה הזו מבטיחה.', 'Step through moves and open the coach explanations for a move or threat. Advanced branching exploration is a future direction, not a capability promised by this sample.'))),
            h('article', null, h('span', { className: 'ch-index' }, '03 / SEE YOUR PATTERNS'), h('h3', null, text('לראות מעבר למשחק אחד', 'Look beyond one game')), h('p', null, text('Chess DNA מרכז מדדים ממשחקים שונים. פתח את הדוח האישי שלך כדי לחקור את הנתונים שנשמרו בחשבון.', 'Chess DNA brings together metrics from multiple games. Open your personal report to explore the data saved in your account.'))))),
        h('section', { className: 'ch-section', id: 'home-review-demo' },
          h('div', { className: 'ch-eyebrow' }, 'INTERACTIVE SAMPLE'),
          h('h2', null, text('אותה עמדה.', 'Same position.'), h('br'), text('שאלה אחרת.', 'A different question.')),
          h('p', { className: 'ch-intro' }, text('הלוח וכלי השחמט נשארים מוכרים. סביבם יש מקום נקי להסתכל, להשוות ולהבין.', 'Keep the familiar board and pieces. A focused space around them to look, compare and understand.')),
          h('div', { className: 'ch-review-demo' },
            h('div', { className: 'ch-board-frame' }, h('div', { className: 'ch-board-meta' }, text('עמדת פתיחה לדוגמה', 'Sample opening position')), h(SampleBoard, { position: POSITIONS[choice], createBoard, label: text('לוח הדגמה — ', 'Sample board — ') + (choice === 'played' ? 'Bc4' : 'd4') })),
            h('div', null, h('div', { className: 'ch-eyebrow' }, text('אתה בוחר מה לבדוק', 'YOU CHOOSE WHAT TO EXPLORE')),
              h('div', { className: 'ch-move-options', role: 'group', 'aria-label': text('מסע לדוגמה', 'Sample move') },
                h('button', { 'data-home-move': 'played', 'aria-pressed': choice === 'played', onClick: () => setChoice('played') }, text('המהלך ששוחק', 'Played move'), ' · Bc4'),
                h('button', { 'data-home-move': 'alternative', 'aria-pressed': choice === 'alternative', onClick: () => setChoice('alternative') }, text('אפשרות אחרת', 'An alternative'), ' · d4')),
              h('div', { className: 'ch-move-copy', 'aria-live': 'polite' },
                h('h3', null, choice === 'played' ? text('מוציאים את הרץ למשחק.', 'Bring the bishop into play.') : text('בודקים את המרכז.', 'Explore the centre.')),
                h('p', null, choice === 'played' ? text('המסע Bc4 מפתח את הרץ לאלכסון שמכוון ל־f7. בחר באפשרות האחרת כדי לראות שינוי בעמדה.', 'Bc4 develops the bishop onto a diagonal towards f7. Select the alternative to see the position change.') : text('המסע d4 מציב רגלי במרכז ותוקף את e5. זוהי אפשרות חוקית לבדיקה, לא המלצת מנוע.', 'd4 puts a pawn in the centre and attacks e5. This is a legal option to explore, not an engine recommendation.'))),
              h('p', { className: 'ch-note' }, text('עמדה קבועה להמחשת הממשק. אין כאן ניתוח מנוע, דירוג איכות או טענה שחלופה אחת עדיפה.', 'A fixed position to demonstrate the interface. No engine analysis, quality rating or claim that one move is better.')),
              link('review', 'לפתוח את הסקירה', 'Open game review')))),
        h('section', { className: 'ch-section ch-destination' },
          h('div', null, h('div', { className: 'ch-eyebrow' }, 'CHESS DNA'), h('h2', null, text('לא עוד טבלה.', 'Not another table.'), h('br'), text('הסיפור של המשחק שלך.', 'The story of your chess.')),
            h('p', { className: 'ch-intro' }, text('פתח את הדוח הקיים כדי לראות מדדים מהמשחקים שלך. אין כאן נתונים אישיים מומצאים או הבטחה לשיפור.', 'Open the existing report to see metrics from your games. No fabricated personal data or promises of improvement.')),
            link('dna', 'פתיחת Chess DNA', 'Open Chess DNA', 'ch-button ch-accent'),
            h('div', { className: 'ch-tool-list' }, link('bots', 'בוטים', 'Bots'), link('legends', 'אגדות', 'Legends'), link('puzzles', 'פאזלים', 'Puzzles'), link('openings', 'פתיחות', 'Openings'), link('daily-streak', 'רצף יומי', 'Daily streak'))),
          h('img', { className: 'ch-coach', src: '/coach-avatar.webp', alt: text('מאמן Veyra — האיור הקיים', 'Veyra coach — existing artwork'), loading: 'lazy' }))),
      h('footer', { className: 'ch-footer' },
        h('p', null, text('בטא פרטית · מגיל 18 · הרשמה דורשת אישור מפעיל ואימות אימייל. אווטרים חדשים ותגובות המאמן עדיין בפיתוח.', 'Private beta · Ages 18+ · Signup requires operator approval and email verification. New avatars and coach reactions are still future work.')),
        h('nav', { 'aria-label': text('מדיניות וקרדיטים', 'Policies and credits') },
          h('a', { href: '/legal/terms.html' }, text('תנאי שימוש', 'Terms')), h('a', { href: '/legal/privacy.html' }, text('פרטיות', 'Privacy')),
          h('a', { href: '/legal/cookies.html' }, 'Cookies'), h('a', { href: '/legal/accessibility.html' }, text('נגישות', 'Accessibility')), h('a', { href: '/credits.html' }, text('קרדיטים', 'Credits'))))));
}
