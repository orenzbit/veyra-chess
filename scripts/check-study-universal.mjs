// Run after npm run build, alongside check-study-coverage.mjs for non-ECO legality.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Chess} from '../dist/vendor/veyra-rules/chess-compat.js';
import {studyCatalog} from '../dist/src/study-catalog.js';
import {studyEco} from '../dist/src/study-eco.js';
import {ecoNames} from '../dist/src/study-family-names.js';
import {units,initial,advance} from '../dist/src/study-flow.js';
import {familyName,variantName,idea} from '../dist/src/study-text.js';
const source=JSON.parse(readFileSync('dist/data/repertoire.json'));
const file=readFileSync('dist/data/study-eco.json');
assert.equal(createHash('sha256').update(file).digest('hex'),'6774cac3f9e1856fb31d063b703ff36ec7f4606ade1a1f0cb88d36161e1aa7ca');
const rows=JSON.parse(file);
assert.equal(rows.length,3865);
const catalog=studyEco(studyCatalog(source),rows);
const all=new Map(), ids=new Set(), families=new Set(), counts={};
let decisions=0, originals=0;
const existing=new Set(source.flatMap(o=>o.lines.map(l=>l.moves.map(m=>m[0]).join(' '))));
for(const op of catalog){
  assert(op.lines.length && !families.has(familyName(op)),op.id);
  assert.match(familyName(op),/[א-ת]/);
  families.add(familyName(op));
  const original=source.find(o=>o.id===op.id),list=units(op),names=new Set();
  if(original)assert.deepEqual(list.filter(l=>!l.studySource).map(l=>l.id),units(original).map(l=>l.id));
  for(const l of list){
    const id=op.id+'/'+l.id,san=l.moves.map(m=>m[0]).join(' '),kind=l.studySource||'original';
    counts[kind]=(counts[kind]||0)+1;
    assert(!ids.has(id),id);ids.add(id);
    const title=variantName(op,l);
    assert.match(title,/[א-ת]/);assert.match(idea(op,l),/[א-ת]/);
    assert(!names.has(title),title);names.add(title);
    if(kind==='original') originals++;
    else assert(!existing.has(san)&&!all.has(san),san);
    if(!all.has(san))all.set(san,l);
    const side=l.studyColor||op.color;
    assert(['w','b'].includes(side));
    const n=Math.floor((l.moves.length+Number(side==='w'))/2);
    assert(n>0,id);
    decisions+=n;
    let run=initial();
    for(let i=0;i<3*n+1;i++)run=advance(run,n);
    assert.equal(run.phase,'done',id);
  }
}
assert.equal(originals,1834);
const book=JSON.parse(readFileSync('dist/data/openings.json'));
assert.equal(book.length,1827);
for(const entry of book)assert(all.has(entry.m),entry.id);
assert.equal(all.size,existing.size+ids.size-originals);
const cache=new Map(),start=new Chess().fen();
for(const row of rows){
  const line=all.get(row.moves.join(' '));
  assert(line?.studyAliases?.includes(row.name)&&line.studyAliases.includes(row.eco),row.name);
  assert.match(ecoNames[row.name.split(':')[0].trim()],/^[^a-zA-Z]+$/);
  let fen=start;
  for(const san of row.moves){
    const key=fen+' '+san;
    if(!cache.has(key)){
      const board=new Chess(fen);
      assert.equal(board.move(san)?.san,san,row.name);
      cache.set(key,board.fen());
    }
    fen=cache.get(key);
  }
}
console.log('PASS',JSON.stringify({families:catalog.length,units:ids.size,uniqueSAN:all.size,decisions,counts,ecoRows:rows.length,ecoTransitions:cache.size}));
