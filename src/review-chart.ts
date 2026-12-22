import { reviewScoreText } from './review-metrics.js';
import { timelineMark } from './timeline-marks.js';
import { moveClassLabel, moveClassStyle } from './move-class-style.js';

export function reviewPoint(move, row, index:number) {
  const [,side,,,,number] = (move.before || '').split(' ');
  const white=(side || move.color)==='w';
  const turn=(Number(number)||Math.floor(index/2)+1)+(white?'.':'...')+' '+move.san;
  const mate=move.san.endsWith('#');
  // Terminal searches return zero. The final SAN is from the replayed game.
  const cp=mate?(white?90000:-90000):Number.isFinite(row?.afterScore)?row.afterScore:null;
  const key=row?.classification;
  const mark=timelineMark(key);
  const label=key?moveClassLabel(key,'he'):'טרם סווג';
  const score=mate?(white?'לבן נתן מט':'שחור נתן מט'):reviewScoreText(cp);
  const color=moveClassStyle(key).color;
  const symbol=mark?.symbol || (key==='inaccuracy'?'?!':'');
  return {turn,score,color,symbol,label,y:cp==null?null:50-42*Math.tanh(cp/450)};
}

// Each contiguous run has its own closed white area. Gaps never imply equality.
export function chartArea(points) {
  const n=points.length;
  let path='';
  points.forEach(({y},i)=>{
    if(y==null)return;
    const x=(i+1)*100/n;
    const prev=points[i-1]?.y;
    if(prev==null)path+='M'+(i*100/n)+' 100V'+y+'H'+x;
    else path+='C'+(x-78/n)+' '+prev+' '+(x-22/n)+' '+y+' '+x+' '+y;
    if(points[i+1]?.y==null)path+='V100Z';
  });
  return path;
}

export function ReviewChart({history,rows,selected,onSelect,onActivate}) {
  const h=React.createElement;
  const [hover,setHover]=React.useState(null);
  const [keyboard,setKeyboard]=React.useState(false);
  const points=React.useMemo(()=>history.map((m,i)=>reviewPoint(m,rows[i],i)),[history,rows]);
  const area=React.useMemo(()=>chartArea(points),[points]);
  const n=points.length, cursor=points[selected];
  if(!cursor)return null;
  const at=hover??selected, shown=points[at]||cursor;
  const text=p=>[p.turn,p.label,p.score].join(' · ');
  const x=i=>((i+1)*100/n)+'%';
  const indexAt=e=>{
    const r=e.currentTarget.getBoundingClientRect();
    return Math.max(0,Math.min(n-1,Math.round((e.clientX-r.left)*n/r.width)-1));
  };
  const y=shown.y??50;
  const placement=y<34?'below':y>66?'above':at<n/2?'right':'left';
  const edge=y>=34&&y<=66?'':(at+1)/n<.19?' edge-start':(at+1)/n>.81?' edge-end':'';
  return h('div',{className:'review-chart'},
    h('div',{className:'chart-plot',dir:'ltr',
      onPointerMove:e=>{setKeyboard(false);setHover(indexAt(e));},
      onPointerDown:e=>{setKeyboard(false);setHover(indexAt(e));},
      onPointerCancel:()=>setHover(null),onPointerLeave:()=>setHover(null),
      onClick:e=>{if(e.detail){setHover(null);onActivate(indexAt(e));}}},
      h('div',{className:'chart-reveal','aria-hidden':true},
        h('svg',{viewBox:'0 0 100 100',preserveAspectRatio:'none'},
          h('path',{d:area,fill:'#fff'})),
        ...points.map((p,i)=>p.y==null?
          h('span',{key:i,className:'chart-gap',style:{left:i*100/n+'%',width:100/n+'%'}}):
          (p.symbol||i===hover)&&h('span',{key:i,className:'chart-dot',style:{backgroundColor:p.color,left:x(i),top:p.y+'%'}}))),
      h('span',{className:'chart-zero'}),
      h('span',{className:'chart-guide',style:{left:x(at)}}),
      (hover!=null||keyboard)&&h('span',{className:'chart-tip '+placement+edge,role:'tooltip',
        style:{'--x':x(at),'--y':y+'%'}},h('bdi',null,shown.score)),
      h('input',{type:'range',min:0,max:n-1,step:1,value:selected,'aria-label':'ציר הערכה מנקודת המבט של לבן','aria-valuetext':text(cursor),
        onFocus:()=>setKeyboard(true),onBlur:()=>setKeyboard(false),
        onKeyDown:e=>{
          e.stopPropagation();setHover(null);setKeyboard(true);
          if(e.key==='Enter'||e.key===' '){e.preventDefault();onActivate(selected);}
        },
        onChange:e=>onSelect(Number(e.currentTarget.value))})),
    h('div',{className:'chart-value'},h('bdi',{dir:'ltr'},shown.turn),' ',h('bdi',null,shown.symbol),' ',shown.label,' · ',h('bdi',null,shown.score)),
    h('details',{className:'chart-key'},h('summary',null,
      points.some(p=>p.y==null)?'נתונים חלקיים · מקרא':'יתרון לבן למעלה · שחור למטה · מקרא'),
      'הגובה דחוס. הפסים האלכסוניים מציינים נתונים חסרים. המספר במט סופר מסעים של הצד המנצח לפי חיפוש המנוע. ',
      '!! בריליאנט · ! מצוין · ?! אי־דיוק · ? טעות · ?? שגיאה גסה · ✗ החמצה. חצים לבחירה, Enter לפתיחה.'));
}
