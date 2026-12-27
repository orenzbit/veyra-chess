// MIT. Independent SAN/UCI replay of the Dragon pilot with the client rules.
import { Chess } from '../public/vendor/veyra-rules/chess-compat.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const data = name => JSON.parse(readFileSync(new URL('../public/data/'+name+'.json',import.meta.url)));
const book = data('openings'), notes = data('opening-explanations');
const workshop = readFileSync(new URL('../data-src/veyra-openings.txt',import.meta.url),'utf8')
  .split('\n').filter(line=>line.startsWith('Sicilian Defense: Dragon Variation, '));
const root = 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6';
const dragon = book.filter(line=>line.m===root||line.m.startsWith(root+' '));
const positions = new Map(), endings = new Map();
const key = board => {
  const fields = board.fen().split(' ').slice(0,4);
  if (fields[3]!=='-' && !board.moves({verbose:true}).some(m=>m.flags.includes('e'))) fields[3]='-';
  return fields.join(' ');
};
function checkNote(id,all) {
  const note = all[id];
  assert.ok(note?.he?.trim() && note?.en?.trim());
  assert.equal(note.reviewed,false);
  assert.equal(note.lineMove,'g6');
}
function addUnique(set,position) {
  assert.ok(!set.has(position),'Duplicate position '+position);
  set.add(position);
}
const unique = new Set();
for (const line of dragon) {
  const board = new Chess();
  for (const san of line.m.split(' ')) assert.equal(board.move(san).san,san);
  const position = key(board);
  positions.set(line.id,position);
  endings.set(position,(endings.get(position)||0)+1);
}
assert.equal(workshop.length,12);
for(const source of workshop) {
  const [,moves] = source.split(' | ');
  const matches = dragon.filter(line=>line.m===moves);
  assert.equal(matches.length,1);
  const [{id,uci}] = matches;
  checkNote(id,notes);
  const board = new Chess();
  for (const move of uci.split(' ')) board.move({from:move.slice(0,2),to:move.slice(2,4)});
  assert.equal(key(board),positions.get(id));
  assert.equal(board.turn(),uci.split(' ').length%2?'b':'w');
  assert.equal(endings.get(key(board)),1);
  addUnique(unique,key(board));
  const prefix = moves.split(' ');
  const [cut,wrong,reply] = prefix[10]==='Be3' ? [11,'g5','Bxg5'] :
    prefix[10]==='Be2' ? [14,'Nf5','gxf5'] : prefix[10]==='f4' ? [11,'g5','fxg5'] : [14,'Nf5','gxf5'];
  const example = new Chess();
  for(const san of [...prefix.slice(0,cut),wrong,reply]) assert.equal(example.move(san).san,san);
  console.log(id,board.fen());
}
assert.throws(()=>checkNote('unknown',notes));
assert.throws(()=>checkNote('sample',{sample:{en:'missing translation',reviewed:false,lineMove:'g6'}}));
assert.throws(()=>addUnique(unique,[...unique][0]));
assert.throws(()=>new Chess().move('e5'));
console.log({lines:dragon.length,uniqueFinalPositions:endings.size,newUnique:unique.size});
