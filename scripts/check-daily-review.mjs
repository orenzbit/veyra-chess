import { Chess } from '../rules-src/chess-compat.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  uniqueDailyGames, dailyHighlight, DAILY_REVIEW_MAX_GAMES, DAILY_REVIEW_MIN_GAME_MOVES, localDateKey, yesterdayLocalDate, selectYesterdayGames, classifyDailyCandidates, rankDailyGames,
} from '../src/daily-review.ts';

let passed = 0;
function test(name, fn) {
  try { fn(); passed += 1; console.log(`ok - ${name}`); }
  catch (error) { console.error(`FAIL - ${name}\n  ${error.message}`); process.exitCode = 1; }
}

test('yesterday follows the local calendar, including month and year boundaries', () => {
  const now = new Date(2027, 0, 1, 12, 0, 0);
  assert.equal(localDateKey(now), '2027-01-01');
  assert.equal(yesterdayLocalDate(now), '2026-12-31');
  assert.equal(yesterdayLocalDate(new Date(2026, 2, 1, 12, 0, 0)), '2026-02-28');
});

test('selects only timestamped, real games from the requested local day', () => {
  const now = new Date(2026, 11, 14, 12, 0, 0);
  const target = yesterdayLocalDate(now);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 10, 0, 0);
  const inYesterday = new Date(start.getTime()).toISOString();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 9, 0, 0).toISOString();
  const games = [
    { id: 'yesterday', source: 'chesscom', pgn: '1. e4 e5', playedAt: inYesterday },
    { id: 'today', source: 'chesscom', pgn: '1. d4 d5', playedAt: today },
    { id: 'date-only', source: 'lichess', pgn: '1. c4 e5', date: target },
    { id: 'demo', source: 'demo', pgn: '1. e4 e5', playedAt: inYesterday },
    { id: 'bad-pgn', source: 'chesscom', pgn: '', playedAt: inYesterday },
    { id: 'bad-time', source: 'chesscom', pgn: '1. e4 e5', playedAt: 'not-a-date' },
  ];
  assert.deepEqual(selectYesterdayGames(games, target).map(g => g.id), ['yesterday']);
});

test('ranking prefers the player accuracy and does not reward a win over a stronger loss', () => {
  const ranked = rankDailyGames([
    { id: 'win', result: 'win', accuracy: 78, seriousErrors: 2, ownMoves: 25, moveCount: 30 },
    { id: 'loss', result: 'loss', accuracy: 92, seriousErrors: 1, ownMoves: 30, moveCount: 35 },
  ]);
  assert.deepEqual(ranked.map(g => g.id), ['loss', 'win']);
});

test('ties use serious-error rate, then longer games; inputs are not mutated', () => {
  const games = [
    { id: 'more-errors', accuracy: 88, seriousErrors: 4, ownMoves: 20, moveCount: 40 },
    { id: 'fewer-errors', accuracy: 88, seriousErrors: 1, ownMoves: 20, moveCount: 25 },
    { id: 'longer', accuracy: 88, seriousErrors: 1, ownMoves: 20, moveCount: 50 },
  ];
  const before = games.map(g => g.id);
  assert.deepEqual(rankDailyGames(games).map(g => g.id), ['longer', 'fewer-errors', 'more-errors']);
  assert.deepEqual(games.map(g => g.id), before);
});

test('short games and unknown player sides are excluded rather than assigned a score', () => {
  const grouped = classifyDailyCandidates([
    { id: 'eligible', playerColor: 'white', playerColorKnown: true, moveCount: 9 },
    { id: 'too-short', playerColor: 'black', playerColorKnown: true, moveCount: 8 },
    { id: 'unknown-side', playerColor: 'black', playerColorKnown: false, moveCount: 40 },
  ]);
  assert.deepEqual(grouped.eligible.map(g => g.id), ['eligible']);
  assert.deepEqual(grouped.tooShort.map(g => g.id), ['too-short']);
  assert.deepEqual(grouped.unknownSide.map(g => g.id), ['unknown-side']);
  assert.equal(DAILY_REVIEW_MIN_GAME_MOVES, 9);
});

test('analysis workload is explicitly bounded', () => {
  assert.equal(DAILY_REVIEW_MAX_GAMES, 8);
});

test('the app wires the report into Home and opens selected games with their saved analysis', () => {
  const main = readFileSync('src/main.ts', 'utf8');
  const home = readFileSync('src/home-page.ts', 'utf8');
  assert.match(main, /runDailyReview/);
  assert.match(main, /openDailyReviewGame/);
  assert.match(main, /selectYesterdayGames/);
  assert.match(main, /veyra_daily_review_v1/);
  assert.match(home, /ch-daily-review/);
  assert.match(home, /onOpenDailyReview/);
});

test('duplicate games use one slot and one analysis', () => {
  const a = {id:'a', pgn:'first'};
  const b = {id:'b', pgn:'second'};
  assert.deepEqual(uniqueDailyGames([a,{...a},b]), [a,b]);
});

test('archive reads the shared ranking without starting a second engine', () => {
  const panel = readFileSync('src/daily-panel.ts','utf8');
  const main = readFileSync('src/main.ts','utf8');
  assert.doesNotMatch(panel, /analyzeGameMoves|analyzePosition|dailyPicks|fetch\(/);
  assert.match(main, /report:activeDailyReview/);
  assert.match(main, /dailyReview:activeDailyReview/);
});

test('the archive board highlights the player’s best moment in saved rows', () => {
  const game = {pgn:'1. e4 e5 2. Nf3 Nc6 *', playerColor:'black',
    moves:['brilliant','good','good','best'].map((classification,index)=>({index,classification}))};
  const board=new Chess();
  board.loadPgn(game.pgn);
  const view=dailyHighlight(Chess,game);
  assert.equal(view.ply,3);
  assert.equal(view.fen,board.fen());
  assert.throws(()=>dailyHighlight(Chess,{...game,moves:[]}));
});

console.log(`daily review: ${passed} passed`);
