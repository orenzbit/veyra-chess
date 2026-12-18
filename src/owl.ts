export function mood(kind:string,loading:boolean,explaining:boolean){
 if(loading)return 'thinking';
 if(explaining)return 'guide';
 if(kind==='brilliant')return 'proud';
 if(kind==='best')return 'nod';
 return ['blunder','mistake','miss','inaccuracy','book','forced','excellent','great','win','loss','good','draw','neutral'].includes(kind)?kind:'calm';
}
const both=(part:string)=>part+'<g transform="translate(120 0) scale(-1 1)">'+part+'</g>';
const props=`<g class="prop">
<g class="rook"><path d="M-10 -31H-5V-26H-2V-31H2V-26H5V-31H10V-21L6 -17L8 -8H11V-4H-11V-8H-8L-6 -17L-10 -21Z" fill="#fff1c3" stroke="#40251c" stroke-width="1.4"/><path d="M-7 -19H7M-8 -9H8" stroke="#bb8029" stroke-width="2"/></g>
<g class="medal"><circle cy="-20" r="14" fill="#20b799" stroke="#c7ffec" stroke-width="1.5"/><path fill="white" d="M-6 -29h5l-.5 12h-4ZM1 -29h5l-.5 12h-4ZM-6 -15h5v4h-5ZM1 -15h5v4H1Z"/><path fill="#fff6b5" d="M15 -41l2 5 5 2-5 2-2 5-2-5-5-2 5-2ZM-15 -23l2 4 4 2-4 1-2 5-2-5-4-1 4-2Z"/></g>
<path class="cup" fill="#ffce55" stroke="#7d4418" d="M-12 -32H12Q12 -17 3 -15V-9H11V-5H-11V-9H-3V-15Q-12 -17 -12 -32Z"/></g>`;
const hand=(side:string)=>`<g class="wing ${side}">${side==='left'?props:''}
<path d="M-10 11Q-15 2 -10 -8Q-8 -14 -5 -11Q-2 -19 2 -13Q9 -17 9 -5Q16 -9 13 -1Q12 7 6 11Z" fill="#71391e" stroke="#321e1b" stroke-width="1.5"/>
<path d="M-10 1Q-12 -14 -6 -11L-5 -2Q-7 -19 1 -13L2 -3Q2 -17 8 -12L8 -1Q17 -10 11 1L5 7L-2 4L-7 6Z" fill="#be712e"/>
<path d="M-10 -5Q-9 -13 -6 -10L-7 -5ZM-4 -8Q-3 -16 0 -12L-1 -7ZM3 -8Q5 -15 8 -10L6 -6Z" fill="#f3b858"/>
<path d="M-12 9L9 8L10 15L-12 16Z" fill="#faf2dc"/><path d="M-13 13L11 12L10 30Q-5 39 -15 26Z" fill="#233956" stroke="#101c32" stroke-width="1.5"/><circle cx="-8" cy="18" r="1.7" fill="#f4c668"/></g>`;
const eye=(x:number)=>`<g transform="translate(${x} 46)"><circle r="16" fill="#241923" stroke="#ffdb82" stroke-width="2"/>
<g class="owl-eye"><circle r="12" fill="#db8520"/><circle r="9" fill="#ffbd39"/><g class="owl-gaze"><circle r="6.7" fill="#101524"/><circle cx="-2" cy="-3" r="2.4" fill="white"/></g></g>
<path d="M-12 1Q-11 -10 0 -12" fill="none" stroke="white" opacity=".5"/></g>`;
export const art=`<svg viewBox="-14 -12 148 148" aria-hidden="true">
<path fill="#101d35" stroke="#607495" d="M10 116Q11 81 44 78H76Q109 81 110 116Z"/>
<path fill="#fff6de" d="M35 79H85L60 118Z"/><path fill="#942944" d="M51 86H69L64 95L68 110L60 118L52 110L56 95Z"/>
<path fill="#304468" stroke="#72819a" d="M41 78L24 91L36 94L31 99L57 117ZM79 78L96 91L84 94L89 99L63 117Z"/>
<path fill="#fedd88" d="M91 97l4 5-4 5-4-5Z"/>
<g class="owl-head"><path fill="#66351e" stroke="#e2a257" stroke-width="2" d="M13 32L6 4L32 16Q60 4 88 16L114 4L107 32Q119 77 60 87Q1 77 13 32Z"/>
<path fill="#b96829" d="M13 13Q60 31 107 13L90 35L60 74L30 35Z"/>
${both('<path fill="#df913e" d="M8 8L35 21L23 21L34 27L17 23ZM7 39L23 54L6 51L17 62L8 60Q20 79 45 77Z"/><path fill="#ffcb6d" d="M12 14L22 20L18 20ZM11 53L22 60L16 59Z"/>')}
${[0,1,2].map(r=>Array.from({length:5-r},(_,i)=>'<path transform="translate('+(36+r*6+i*12)+' '+(15+r*6)+')" d="M-5 0Q0 4 5 0L0 6Z" fill="#efaa56" opacity=".65"/>').join('')).join('')}
<path fill="#ffdf9b" d="M60 42C6 -11 -6 62 42 74L60 83L78 74C126 62 114 -11 60 42Z"/>
<path fill="#fff2cb" d="M20 49Q26 74 53 68L60 78L67 68Q94 74 100 49Z"/>
${both('<path fill="#db944a" d="M14 50L24 59L17 57L29 68L24 60L36 69L31 62L45 73L42 67L52 77Q21 72 14 50Z"/><path fill="#fff6cc" d="M16 53L26 60L19 58ZM25 61L33 65L30 66ZM36 67L43 70L40 71Z"/>')}
<g class="jaw"><path fill="#f69121" d="M48 57Q60 87 72 57Z"/><path fill="#451722" d="M49 57Q60 81 71 57Z"/><path fill="#ff8380" d="M54 65Q60 60 66 65Q60 73 54 65Z"/></g>
<path fill="#d97915" d="M49 57Q60 67 71 57L60 49Z"/><path fill="#ffc142" d="M49 57L60 61V49Z"/>
<path d="M51 46Q60 39 69 46M12 42L23 45M108 42L97 45" stroke="#ffc561" stroke-width="3" fill="none"/>
${eye(39)}${eye(81)}
${both('<path class="smile-eye" d="M26 48Q39 30 52 48" stroke="#ffcd63" stroke-width="4" fill="none" stroke-linecap="round"/><g class="brow"><path fill="#412115" d="M10 15Q30 25 56 31L54 39Q35 32 22 31L27 29Z"/><path fill="#915125" d="M14 18L48 30L30 27Z"/></g>')}
<g class="specs" stroke="#162439" stroke-width="3.4" fill="#93ddff" fill-opacity=".17"><circle cx="39" cy="47" r="16"/><circle cx="81" cy="47" r="16"/><path d="M55 46Q60 41 65 46M23 44L14 39M97 44L106 39" fill="none"/><path d="M27 45Q28 36 38 35M69 45Q70 36 80 35" fill="none" stroke="white" stroke-width="2" opacity=".8"/></g>
<path class="owl-star" fill="#ffd672" d="M104 1L108 12L119 16L108 20L104 31L100 20L89 16L100 12Z"/></g>
${both('<path class="sleeve" d="M35 104Q12 115 22 94" fill="none" stroke="#213754" stroke-width="18" stroke-linecap="round"/>')}
<g transform="translate(24 94)">${hand('left')}</g><g transform="translate(96 94) scale(-1 1)">${hand('right')}</g>
<g class="folio"><path fill="#164449" stroke="#f8ce82" stroke-width="2" d="M31 84L60 90L89 84V111L60 117L31 111Z"/><path stroke="#f4d492" d="M60 91V116M37 92L54 96M66 96L83 92M37 98L54 102M66 102L83 98"/></g></svg>`;
export function Owl({kind,loading,explaining,open,lang}:any){
 const reset=e=>e.currentTarget.style.removeProperty('--look');
 return React.createElement('button',{type:'button',className:'veyra-owl','data-mood':mood(kind,loading,explaining),
 'aria-label':open?(lang==='he'?'הסבר המהלך':'Explain move'):'Veyra',
 onPointerMove:e=>{const b=e.currentTarget.getBoundingClientRect();const axis=p=>Math.max(-3,Math.min(3,6*p-3))+'px';
 e.currentTarget.style.setProperty('--look','translate('+axis((e.clientX-b.left)/b.width)+','+axis((e.clientY-b.top)/b.height)+')')},
 onPointerLeave:reset,onPointerCancel:reset,onClick:e=>{if(open)return open();if(!matchMedia('(prefers-reduced-motion: reduce)').matches)e.currentTarget.querySelector('svg').animate([{transform:'none'},{transform:'translateY(4px)'},{transform:'none'}],{duration:340})},
 dangerouslySetInnerHTML:{__html:art}});
}
