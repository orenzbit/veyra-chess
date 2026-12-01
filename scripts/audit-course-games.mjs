// Run after npm run build. Only aggregates leave the parser.
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { Chess } from '../public/vendor/veyra-rules/chess-compat.js';
import { courseGameSplit, stableCourseGameId, courseGamePlayedAt } from '../dist/src/course-game-identity.js';

const hashes = new Set(), games = new Set(), sealed = new Set();
const profile = JSON.parse(readFileSync('public/data/bots/orenzbit.json'));
const protectedLinks = new Set(profile.holdoutGameKeys);
const files = readdirSync('.').filter(n => /^orenzbit-\d{4}-\d{2}(?: \(1\))?\.pgn$/.test(n)).sort((a,b) => a.length-b.length || a.localeCompare(b));
const audit = { files:0, duplicateFiles:0, changedSourceHashes:0, blocks:0, duplicateGames:0, illegal:0, invalidDate:0, differentMonth:0, wrongPlayer:0, noMoves:0, legalUnique:0, train:0, validation:0, final:0 };
for (const file of files) {
  const source = readFileSync(file);
  const sha = createHash('sha256').update(source).digest('hex');
  if (hashes.has(sha)) {audit.duplicateFiles++; continue;}
  hashes.add(sha); audit.files++;
  if (profile.sourceFileSha256[file] !== sha) audit.changedSourceHashes++;
  for (const pgn of source.toString().split(/(?=^\[Event\s)/m).filter(x=>x.trim())) {
    audit.blocks++;
    const headers = Object.fromEntries([...pgn.matchAll(/^\[(\w+) "([^"]*)"\]/gm)].map(m=>[m[1],m[2]]));
    const date = String(headers.UTCDate || headers.Date).replace(/\./g,'-');
    const game = {pgn,date};
    const id = stableCourseGameId(game);
    if (games.has(id)) {audit.duplicateGames++; continue;} games.add(id);
    const split = courseGameSplit(game);
    if (protectedLinks.has(headers.Link)) {
      sealed.add(headers.Link);
      assert.equal(split,'final');
      assert.equal(courseGameSplit({...game,pgn:pgn.replace(/^\[(?:Link|Site)[^\n]*\n/gm,'').replace(/\{[^}]*\}/g,' ')}),'final');
    }
    assert.equal(stableCourseGameId({...game,id:'chesscom:'+headers.Link,fingerprint:'different-representation'}),id);
    if (!courseGamePlayedAt(game)) {audit.invalidDate++; continue;}
    if (date.slice(0,7)!==file.slice(9,16)) audit.differentMonth++;
    if (![headers.White,headers.Black].some(x=>x?.toLowerCase()==='orenzbit')) {audit.wrongPlayer++; continue;}
    const board = new Chess();
    try { board.loadPgn(pgn); } catch {audit.illegal++; continue;}
    if (!board.history().length) {audit.noMoves++; continue;}
    audit.legalUnique++; audit[split]++;
  }
}
assert.equal(sealed.size,188);
assert.equal(audit.train+audit.validation+audit.final,audit.legalUnique);
console.log(JSON.stringify({...audit, originalTestIdsAccountedFor:sealed.size},null,2));
