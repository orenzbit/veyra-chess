// Writes learning/*.json (mission section 7). Thresholds are working decisions, NOT calibrated on learners.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const OUT = new URL('../', import.meta.url).pathname;
mkdirSync(OUT + 'learning', { recursive: true });
const P = JSON.parse(readFileSync(OUT + 'players/tal/positions.json', 'utf8'));
const usable = P.filter((p) => p.dataset_split === 'train');
const count = (cats) => usable.filter((p) => p.categories.some((c) => cats.includes(c))).length;
const pos = (...categories) => ({ source: 'players/tal/positions.json', categories, exclude_split: 'exam_reserve', available: count(categories) });
const R = (id, name, data_status, trigger, required_evidence, minimum_samples, intervention, difficulty_change, recommended_positions, success_measure, follow_up, fallback) =>
  ({ rule_id: id, name_he: name, data_status, trigger, required_evidence, minimum_samples, intervention, difficulty_change, recommended_positions, success_measure, follow_up, fallback, confidence: 'UNTESTED_ON_LEARNERS' });
const gameRule = (id, name, category, intervention, positions) => R(id, name, 'AVAILABLE', { metric: 'game_error_rate_wilson_low_pct', category, op: '>=', value: 30 },
  'UserEvolutionState.courseGames[].opportunities / errors (src/evolution-store.ts); only games with split = "train" (validation and final are excluded)', { opportunity_games: 8 }, intervention, 0, positions,
  'error rate over the next 5 opportunity games is below the baseline rate (LessonFollowUpTracker.targetGames = 5)', 'measure after 5 new opportunity games', 'after 2 cycles without improvement apply R14');
const attemptRule = (id, name, metric, category, min, intervention, positions, value = 40) => R(id, name, 'PARTIAL', { metric, category, op: '>=', value },
  'learning-history attempts (src/learning-history.ts) stored with kind "puzzle" and topic "tal:<category>"; needs the Tal items to be wired into the UI', { distinct_first_attempts: min }, intervention, -1, positions,
  'wilson lower bound of clean first attempts >= 60 on new positions of this category', 'repeat 7 days later with unseen positions', 'worked example with hint level 1, then retry');
const rules = [
  gameRule('R01', 'כלים תלויים: חולשה חוזרת', 'hanging-pieces-tactics', 'לפני כל מסע: "מה תלוי אצלי ואצלו?" ואז 6 עמדות טקטיקה', pos('tactic', 'apparent_offer_tactically_covered')),
  gameRule('R02', 'המרת סיום', 'endgame-conversion', '6 עמדות סיום ומשחק תרגול מעמדת סיום', pos('endgame')),
  gameRule('R03', 'מלכודות פתיחה', 'opening-traps-personal', 'הפניה לקורס הפתיחות הקיים בפתיחה שבה נפלת', { source: 'existing opening courses', categories: [], available: null }),
  gameRule('R04', 'לחץ שעון', 'clock-tilt-discipline', 'תרגול בקצב: שני מועמדים והחלטה', pos('quiet_decision', 'defence')),
  attemptRule('R05', 'הקרבה בלי בסיס', 'unsound_offer_choice_wilson_low_pct', 'sacrifice_decision', 12, 'לפני הקרבה למצוא את התשובה הטובה ביותר של היריב', pos('sacrifice_engine_disputed', 'apparent_offer_tactically_covered'), 25),
  attemptRule('R06', 'החמצת הקרבה מבוססת', 'error_rate_wilson_low_pct', 'sacrifice_engine_ok', 12, 'רשימת מסעים כופים כולל נתינת חומר', pos('sacrifice_engine_ok', 'pawn_or_small_investment')),
  attemptRule('R07', 'הגנה תחת לחץ', 'error_rate_wilson_low_pct', 'defence', 10, 'קודם לנקוב באיום, אחר כך מסע', pos('defence')),
  attemptRule('R08', 'מסע שקט', 'forcing_choice_instead_of_quiet_wilson_low_pct', 'quiet_decision', 10, 'לשקול מסע אחד שאינו שח או הכאה', pos('quiet_decision')),
  R('R09', 'עונה מהר וטועה', 'AVAILABLE', { metric: 'fast_share_of_wrong_first_attempts_pct', op: '>=', value: 60, fast_ms: 8000 }, 'attempts[].ms, kind, first', { wrong_first_attempts: 10 },
    'הינשוף: too_fast; לבקש שני מועמדים לפני תשובה', 0, pos('tactic', 'quiet_decision'), 'share of fast wrong answers below 40% on the next 10 wrong answers', 're-check after 10 wrong answers', 'no penalty; keep reminding once per session'),
  R('R10', 'קצב: להקשות', 'AVAILABLE', { metric: 'pacing_direction', op: '==', value: 1 }, 'pacing(book, topic) in src/learning-history.ts (existing)', { distinct_first_attempts: 20 }, 'להגיש את הרמה הבאה', 1, { source: 'same topic, difficulty.level + 1', available: null }, 'pacing stays >= 0 after 20 more', '20 attempts', 'return to previous level'),
  R('R11', 'קצב: להקל', 'AVAILABLE', { metric: 'pacing_direction', op: '==', value: -1 }, 'pacing(book, topic) in src/learning-history.ts (existing)', { distinct_first_attempts: 20 }, 'להגיש רמה קלה יותר ודוגמה פתורה', -1, { source: 'same topic, difficulty.level - 1', available: null }, 'pacing returns to 0', '20 attempts', 'apply R14'),
  R('R12', 'טעות בודדת', 'AVAILABLE', { metric: 'single_game_mistake', op: '==', value: 1 }, 'mistakesFromGame (src/mistake-review.ts, existing)', { mistakes: 1 }, 'להוסיף לתור החזרה של הטעויות בלבד. לא להכריז על חולשה.', 0, { source: 'the mistake position itself', available: null }, 'solved at the 7-day step', '1, 3, 7 days (existing ladder)', 'back to day 1 (existing)'),
  R('R13', 'שיפור מוכח', 'AVAILABLE', { metric: 'follow_up_wilson_high_below_baseline', op: '==', value: 1 }, 'LessonFollowUpTracker baseline and follow-up', { follow_up_opportunity_games: 8 }, 'הינשוף: personal_improvement; להוריד את תדירות התרגול', 0, { source: 'maintenance: 2 positions per week of the same category', available: null }, 'no return of R01-R04 for 30 days', '30 days', 'resume normal frequency'),
  R('R14', 'ההתערבות לא עוזרת', 'AVAILABLE', { metric: 'cycles_without_improvement', op: '>=', value: 2 }, 'two follow-up windows of the same category', { follow_up_windows: 2 }, 'להחליף שיטה: דוגמה פתורה, הסבר קולי, משחק מהעמדה', -1, { source: 'difficulty.level 1-2 of the same category', available: null }, 'improvement in the third window', '5 opportunity games', 'show the data to the learner and ask which goal to focus on'),
];
const w = (n, d) => writeFileSync(OUT + 'learning/' + n, JSON.stringify(d, null, 1));
w('adaptive-rules.json', { version: '0.1', principles: ['לא מכריזים על חולשה מטעות אחת', 'כל כלל דורש מספר הזדמנויות ולא רק מספר טעויות', 'נתון חסר הוא לא אפס', 'הנתונים נשארים בחשבון של המשתמש; לא נשלחים לספק חיצוני'],
  one_rule_at_a_time: 'if several fire, take the one with the highest wilson lower bound; at most one new intervention per session',
  inputs: { rating: 'PARTIAL: userRating per scanned game (evolution-store.ts); no rule uses it yet', time_control: 'AVAILABLE: CourseGameEvidence.speed', openings: 'AVAILABLE: CourseGameEvidence.origin.opening', game_mistakes: 'AVAILABLE', thinking_time: 'PARTIAL: clockSeconds in analyses when the PGN has clocks; ms per exercise attempt',
    exercise_success: 'AVAILABLE', calculation_success: 'NOT_FOUND', memory_success: 'NOT_FOUND', hint_use: 'AVAILABLE: attempts[].hint', new_game_performance: 'AVAILABLE: LessonFollowUpTracker', studied_topics: 'AVAILABLE: courseProgress', goals: 'NOT_FOUND' }, rules });
w('mastery-rules.json', { levels: [
  { id: 'seen', requires: 'at least 1 attempt' },
  { id: 'practising', requires: 'at least 5 distinct first attempts' },
  { id: 'mastered', requires: { distinct_first_attempts: 10, clean_wilson_low_pct: 60, delayed_recheck_days: 7, delayed_recheck_clean: '3 of 4 unseen positions' } },
  { id: 'needs_review', requires: 'delayed recheck failed, or a game rule R01-R04 fires again' }],
  clean_attempt: 'first attempt, kind correct or alternative, hint = 0', exam: { pass_pct: 80, note: 'exams.json currently has 5 items each: pass = 4 of 5; too small to certify mastery' } });
w('spaced-repetition.json', { decision: 'no third scheduler: reuse the two that exist', schedulers: [
  { used_for: 'Tal exercises and lessons', code: 'src/learning-history.ts record()', behaviour: 'mistake, hint or not-first => 1 day; otherwise interval*2+1, max 30 days; no growth when solved before due' },
  { used_for: "the learner's own game mistakes", code: 'src/mistake-review.ts', behaviour: '1, 3, 7 days then retired; failure or hint => day 1' }] });
w('difficulty-model.json', { current: { field: 'positions.json difficulty.level (1-5)', formula: 'min(5, 1 + shallow engine missed it + quiet move + offer + has a single solution)', status: 'UNCALIBRATED' },
  calibration_plan: { min_first_attempts_per_position: 30, replace_with: 'observed clean rate: >=80% level 1, 65-79 level 2, 50-64 level 3, 35-49 level 4, <35 level 5' } });
const solved = usable.filter((p) => p.verified_solutions.length);
const diag = []; for (const c of ['tactic', 'sacrifice_engine_ok', 'defence', 'quiet_decision', 'endgame', 'apparent_offer_tactically_covered']) diag.push(...solved.filter((p) => p.categories.includes(c) && !diag.includes(p.position_id)).slice(0, 2).map((p) => p.position_id));
w('assessment-rules.json', { diagnostic: { position_ids: diag, size: diag.length, use: 'choose a starting difficulty only; two items per topic are far below the 10 needed to call anything a weakness or mastery' },
  exams: { file: 'players/tal/exams.json', hints: 'none', one_attempt_per_item: true, retake_after_days: 2 }, never: ['declare weakness or mastery from the diagnostic', 'reuse exam_reserve positions in practice'] });
console.log(rules.length, 'rules; diagnostic', diag.length); console.table(rules.filter((r) => r.recommended_positions.categories?.length).map((r) => ({ id: r.rule_id, available: r.recommended_positions.available })));
