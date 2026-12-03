import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const main = await readFile(new URL('../src/main.ts', import.meta.url), 'utf8');
const hook = await readFile(new URL('../src/use-player-evolution.ts', import.meta.url), 'utf8');
const store = await readFile(new URL('../src/evolution-store.ts', import.meta.url), 'utf8');

assert.match(main, /import \{ applyConfirmedDnaScanUpdate, retryPersonalBotBuildFromSavedReport \} from '\.\/evolution-store\.js';/);
assert.doesNotMatch(main, /recordCourseScan/);
assert.match(main, /await applyConfirmedDnaScanUpdate\(\{/);
assert.match(main, /analyzedGames: analyzed/);
assert.match(main, /onStateUpdated: next => acceptEvolutionState\(next\)/);
assert.match(main, /onPublicOrenUpdated: next => acceptPublicOrenBot\(next\)/);
assert.match(main, /onBotStatus:status=>\{botOutcome=status/);
assert.match(main, /data-retry-saved-dna-bot/);
assert.match(main, /await retryPersonalBotBuildFromSavedReport\(/);
assert.match(main, /Bot Ready|Bot Failed|Needs More Games/);
assert.match(main, /await startPuzzlesAfterDna\(reportId\)/, 'saved DNA reports must also start the personal-puzzle job');
assert.match(main, /dnaPuzzleStatus\(puzzleOutcome\)/, 'the DNA flow must surface the puzzle-job outcome');
assert.match(hook, /function acceptEvolutionState\(next: UserEvolutionState\)/);
assert.match(hook, /saveLocalEvolutionState\(accepted\)/);
assert.match(main, /getCurrentEvolution,/);
assert.match(store, /expectedRevision: remote\.revision/);
assert.match(store, /deferBotUpdate: true/);
assert.match(hook, /function acceptPublicOrenBot\(next\)/);
assert.match(store, /export async function applyConfirmedDnaScanUpdate\(/);
assert.match(store, /export async function retryPersonalBotBuildFromSavedReport\(/);
assert.match(store, /readLearning|action=learning-games/);
assert.match(store, /ingestDnaScanIntoEvolutionState\(/);
assert.match(store, /publishPublicOrenBotToServer\(/);

console.log('PASS: confirmed DNA report is wired to personal bot ingestion, state persistence, owner publication, and personal-puzzle job start.');
