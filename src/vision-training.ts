import { generatedMemory } from './vision-memory-data.js';
// Original practice positions. The app's rules layer is the sole source of legal moves.
export const squares = Array.from({length:64}, (_,i) => 'abcdefgh'[i%8] + (8 - Math.floor(i/8)));
export type Board = Record<string,string>;
export function shuffled(items: string[]) {
  const a = items.slice();
  for (let i=a.length-1;i>0;i--) {
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]] = [a[j],a[i]];
  }
  return a;
}
export function round() {
  return {order:shuffled(squares), missed:[] as string[], count:0, score:0, clicked:''};
}
export function answer(r: ReturnType<typeof round>, square:string) {
  if (r.clicked || r.count >= 100 || !squares.includes(square)) return r;
  const correct = r.order[r.count] === square;
  const missed = correct ? r.missed : [...r.missed,r.order[r.count]];
  const order = r.order.slice();
  if (r.count===63) {
    // Repeat mistakes, interleaved with fresh recall to avoid predictable repeats.
    const extra = shuffled(squares).slice(0,36);
    const mistakes = shuffled(missed);
    for(let i=0;i<36 && mistakes.length;i++) {
      if(i<mistakes.length || i%2===0) extra[i] = mistakes[i%mistakes.length];
    }
    order.push(...shuffled(extra));
  }
  return {order,missed,score:r.score+Number(correct),count:r.count+1,clicked:square};
}
export const passed = (r: ReturnType<typeof round>) => r.count===100 && r.score===100;
export function pieces(game:any) {
  const board:Board = {};
  for(const sq of squares) {
    const piece = game.get(sq);
    if(piece) board[sq]=piece.color+piece.type;
  }
  return board;
}
export const differences = (a:Board,b:Board) => squares.filter(sq=>a[sq]!==b[sq]);
export const memory = [
  '6k1/8/8/8/3R4/8/8/1K6 w - - 0 1',
  '8/1k6/8/2p5/4P3/8/5K2/8 w - - 0 1',
  '8/7k/8/4b3/3P4/2N5/8/6K1 w - - 0 1',
  '3r4/k7/6p1/8/1P6/5B2/3K4/8 w - - 0 1',
  '5k2/4p3/2n5/8/3P4/4B3/5P2/6K1 w - - 0 1',
  '6k1/5p2/2b3p1/8/3P4/1N6/5P2/6K1 w - - 0 1',
];
export function phase(start:number, view:number, reply:number, now:number) {
  const hide = start + view*1000, end = hide + reply*1000;
  if(now>=end) return {step:'done',seconds:0};
  const watch = now<hide;
  return {step:watch?'watch':'place',seconds:Math.ceil(((watch?hide:end)-now)/1000)};
}
export const ideas = [
  {fen:'6k1/8/6r1/8/8/2b5/8/1K6 w - - 0 1',type:1,targets:['g6','c3'],
   cue:['אילו כלים שחורים עומדים לבדם? סמן אחד.','Which black pieces stand alone? Mark one.'],
   why:['הצריח והרץ לא מגינים זה על זה.','The rook and bishop do not defend each other.'],
   line:['b1c2','c3e5','c2d3','g6g3','d3c4']},
  {fen:'6k1/8/8/3p4/8/4P3/2P5/6K1 w - - 0 1',type:3,targets:['c4','e4'],
   cue:['איפה לבן יכול לערער את המרכז?','Where can White challenge the centre?'],
   why:['גם c4 וגם e4 תוקפים את הרגלי ב־d5.','Both c4 and e4 attack the pawn on d5.'],
   line:['c2c4','d5c4','g1f2','c4c3','f2e2']},
  {fen:'6k1/8/8/8/4n3/8/5P2/6K1 w - - 0 1',type:0,targets:['f2'],
   cue:['איזה רגלי לבן נמצא בסכנה?','Which white pawn is under attack?'],
   why:['הפרש ב־e4 תוקף את f2. המלך מגן עליו.','The e4 knight attacks f2. The king defends it.'],
   line:['f2f3','e4g5','g1f2','g5e6','f2e3']},
  {fen:'6k1/8/8/8/8/8/5PPP/6K1 w - - 0 1',type:2,targets:['f3','g3','h3','f4','g4','h4'],
   cue:['איך נפנה למלך הלבן משבצת מילוט? סמן יעד לרגלי.','How can White give the king breathing room? Mark a pawn destination.'],
   why:['הזזת רגלי מפנה למלך משבצת בשורה השנייה.','Moving a pawn gives the king an escape square on rank two.'],
   line:['h2h3','g8f7','g1h2','f7e6','h2g3']},
];
export function replay(Chess:any, fen:string, line:string[]) {
  const game = new Chess(fen);
  const frames = [pieces(game)];
  const positions=[game.fen()];
  const names:string[] = [];
  for(const uci of line) {
    try {
      const move = game.move({from:uci.slice(0,2),to:uci.slice(2,4),promotion:uci[4]});
      if(!move) break;
      frames.push(pieces(game));
      positions.push(game.fen());
      names.push(move.san);
    } catch { break; }
  }
  return {frames,positions,names,illegal:names.length===line.length ? -1 : names.length};
}
export function firstMiss(frames:Board[], placed:Board) {
  const remaining = differences(frames[frames.length-1],placed);
  for(let i=1;i<frames.length;i++) {
    const sq = remaining.find(s=>frames[i][s]!==frames[i-1][s] && frames.slice(i).every(b=>b[s]===frames[i][s]));
    if(sq) return {ply:i,sq};
  }
  return {ply:0,sq:remaining[0]};
}

export const calculationPositions = [
  ...ideas.map(i=>i.fen),
  '4k2r/8/8/8/8/8/8/4K2R w Kk - 0 1',
  '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2',
  '4k3/P7/8/8/8/8/8/4K3 w - - 0 1',
];

// Keep the first six slots stable for sessions saved before the expansion.
// Each subsequent pass adds a new board at each difficulty, from 3 to 8 pieces.
const memoryTips = [
  ['הצריח ב־d4 חוצה את הלוח בטור d ובשורה 4.','The rook on d4 cuts across file d and rank 4.'],
  ['הרגלים ב־c5 וב־e4 נמצאים משני צדי הטור d.','The pawns on c5 and e4 flank the d-file.'],
  ['הפרש ב־c3, הרגלי ב־d4 והרץ ב־e5 יוצרים אלכסון.','The knight on c3, pawn on d4 and bishop on e5 form a diagonal.'],
  ['הצריח ב־d8 נותן שח למלך ב־d2 לאורך הטור.','The rook on d8 checks the king on d2 down the file.'],
  ['הרץ ב־e3 נמצא בין הרגלים ב־d4 וב־f2 באותו אלכסון.','The bishop on e3 sits between d4 and f2 on one diagonal.'],
  ['הרגלי ב־f7 מגן על הרגלי ב־g6.','The f7 pawn guards the g6 pawn.'],
];
export const memoryDeck = [
  ...memory.map((fen,i)=>({fen,tip:memoryTips[i]})),
  {fen:'8/4k3/8/3P4/2K5/8/8/8 w - - 0 1',
    tip:['המלך ב־c4 שומר על הרגלי ב־d5.','The king on c4 guards the d5 pawn.']},
  {fen:'2k5/8/8/2p5/8/8/2R5/6K1 w - - 0 1',
    tip:['הצריח ב־c2, הרגלי ב־c5 והמלך ב־c8 חולקים טור.','The rook on c2, pawn on c5 and king on c8 share a file.']},
  {fen:'7k/3p4/8/3P4/8/2K5/8/3R4 w - - 0 1',
    tip:['הצריח ב־d1 עומד מאחורי הרגלי שלו ב־d5.','The rook on d1 stands behind its pawn on d5.']},
  {fen:'5k2/8/2n5/4p3/3P4/8/2B5/5K2 w - - 0 1',
    tip:['הפרש ב־c6 מגן על הרגלי ב־e5.','The c6 knight protects the e5 pawn.']},
  {fen:'7k/6p1/4r3/8/2P1P3/8/6K1/R7 w - - 0 1',
    tip:['הרגלים הלבנים ב־c4 וב־e4 שולטים יחד ב־d5.','Both white pawns on c4 and e4 control d5.']},
  {fen:'2k5/1p3p2/8/2b5/5B2/8/2P3P1/5K2 w - - 0 1',
    tip:['הרצים ב־c5 וב־f4 קרובים למרכז בשורות סמוכות.','The bishops on c5 and f4 sit on adjacent ranks near the centre.']},
  {fen:'7k/8/8/8/3K4/8/8/Q7 w - - 0 1',
    tip:['המלכה ב־a1 ניצבת בפינה מול המלך ב־h8.','The queen on a1 faces the opposite corner at h8.']},
  {fen:'8/1k6/8/5p2/5P2/8/6K1/8 w - - 0 1',
    tip:['הרגלים ב־f4 וב־f5 חוסמים זה את זה.','The pawns on f4 and f5 block each other.']},
  {fen:'4k3/8/3p4/8/2N5/8/1P6/4K3 w - - 0 1',
    tip:['הפרש ב־c4 תוקף את d6 ומגן על b2.','The c4 knight attacks d6 and guards b2.']},
  {fen:'1k6/8/1p6/4r3/8/1P6/8/1K4R1 w - - 0 1',
    tip:['שני המלכים ושני הרגלים עומדים בטור b.','Both kings and both pawns stand on the b-file.']},
  {fen:'3k4/2p5/3p4/8/3P4/2P5/8/3K3R w - - 0 1',
    tip:['הרגלי ב־c3 מגן על d4, והרגלי ב־c7 מגן על d6.','The c3 pawn covers d4 and the c7 pawn covers d6.']},
  {fen:'6k1/5pp1/4n3/8/8/4N3/5PP1/6K1 w - - 0 1',
    tip:['הפרשים ב־e3 וב־e6 משקפים זה את זה משני צדי המרכז.','The knights on e3 and e6 mirror each other across the centre.']},
];

// Keep memoryDeck's 18 stable slots for existing checks and persisted indexes.
export const fullMemoryDeck = [...memoryDeck, ...generatedMemory];

export function memoryTiming(fen:string) {
  const board=fen.split(' ')[0];
  const pieces=[...board].filter(c=>/[KQRBNPkqrbnp]/.test(c)).length;
  return {view:Math.max(5,Math.min(30,5+Math.ceil(pieces*0.8))),reply:Math.max(10,Math.min(60,10+Math.ceil(pieces*1.5)))};
}
