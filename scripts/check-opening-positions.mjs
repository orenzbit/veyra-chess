// Run after npm run build. The build already checks SAN on each edge with Veyra rules.
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {Chess} from '../public/vendor/veyra-rules/chess-compat.js';

const read=name=>JSON.parse(readFileSync('dist/data/'+name+'.json','utf8'));
const {version, positions, edges, lines}=read('opening-positions');
const follow=san=>san.split(' ').reduce((id,m)=>edges[id]?.[m],0);

test('every MIT and CC0 opening leads to an indexed position',()=>{
  assert.equal(version,1);
  const expected=[...read('study-eco').map(x=>[x.moves.join(' '),x.name,x.eco,null]),
    ...read('openings').map(x=>[x.m,x.name,null,x.id.split('/')[0]])];
  assert.deepEqual(lines.map(x=>[x.san,x.name,x.eco??null,x.family??null]),expected);
  assert.equal(new Set(positions).size,positions.length);
  assert.equal(edges.length,positions.length);
  const visited=new Set([0]);
  for(const line of lines) {
    let node=0;
    for(const m of line.san.split(' ')){
      node=edges[node][m];
      assert.ok(positions[node],line.san);
      visited.add(node);
    }
  }
  assert.equal(visited.size,positions.length);
});

test('transpositions merge with equivalent legal rights only',()=>{
  const a=follow('d4 d5 c4 e6 Nc3 Nf6');
  assert.ok(a);
  assert.equal(follow('d4 Nf6 c4 e6 Nc3 d5'),a);
  assert.equal(follow('Nf3 d5 d4'),follow('d4 d5 Nf3'));
  assert.notEqual(follow('d4 Nf6 c4 g6 Nc3 d5'),a);
  assert.equal(follow('e4 e5 e4'),undefined);
  assert.ok(positions[follow('e4')].endsWith(' b KQkq -'));
  const ep=positions.filter(p=>!p.endsWith(' -'));
  assert.ok(ep.length);
  for(const fen of ep)assert.ok(new Chess(fen+' 0 1').moves({verbose:true}).some(m=>m.flags.includes('e')));
  const castle=follow('e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O');
  assert.ok(positions[castle].includes(' b kq '));
});
