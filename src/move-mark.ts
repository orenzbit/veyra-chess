import {squareCenter} from './board-arrows.js';

export type MoveMarks = {correctSquare?:string; wrongSquare?:string; hintSquare?:string};

// Match the existing arrow layer's coordinate system, including rotated boards.
export function MoveMark({correctSquare,wrongSquare,hintSquare,orientation}: MoveMarks & {orientation:'white'|'black'}) {
  const square=correctSquare||wrongSquare||hintSquare;
  if (!square || !/^[a-h][1-8]$/.test(square)) return null;
  const h=React.createElement;
  const {x,y}=squareCenter(square,100,orientation);
  const kind=correctSquare?'correct':wrongSquare?'wrong':'hint';
  return h('svg',{className:'arrow-layer move-mark '+kind+'-mark',viewBox:'0 0 100 100',
    ['data-'+kind+'-square']:square,'aria-hidden':true,focusable:false},
    kind==='hint'
    ? h('rect',{x:x-5.85,y:y-5.85,width:11.7,height:11.7,rx:.85,
        fill:'#a3ea5940',stroke:'#438a22',strokeWidth:.72})
    : h('g',{transform:`translate(${x+3.3} ${y-3.3})`},
        h('circle',{r:2.62,fill:wrongSquare?'#da3636':'#45a641',stroke:'white',strokeWidth:.25}),
        h('path',{d:wrongSquare?'M-1.06 -1.06 L1.06 1.06 M1.06 -1.06 L-1.06 1.06':'M-1.32 0 L-.35 .96 L1.37 -1.02',
          fill:'none',stroke:'white',strokeWidth:.72,strokeLinecap:'round',strokeLinejoin:'round'})));
}
