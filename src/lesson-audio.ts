// Short synthesized cues. No audio data or external requests.
export function useLessonAudio(){
  const h=React.createElement;
  const [volume,setVolume]=React.useState(0);
  const [reduced,setReduced]=React.useState(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
  const ctx=React.useRef(null);
  React.useEffect(()=>()=>{ctx.current?.close().catch(()=>{});},[]);
  function enable(value){
    setVolume(value);
    if(value&&window.AudioContext){
      ctx.current??=new AudioContext();
      ctx.current.resume().catch(()=>{});
    }
  }
  function cue(type:string){
    const ac=ctx.current;
    if(!ac||!volume)return;
    const osc=ac.createOscillator(),gain=ac.createGain(),t=ac.currentTime;
    const hz=({correct:660,alternative:495,mistake:220,capture:330,check:550,move:440})[type]||440;
    osc.frequency.setValueAtTime(hz,t);
    osc.frequency.linearRampToValueAtTime(type==='mistake'?165:hz*1.25,t+.09);
    gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(volume*.001,t+.01);
    gain.gain.linearRampToValueAtTime(0,t+.15);
    osc.connect(gain);gain.connect(ac.destination);osc.start();osc.stop(t+.16);
  }
  return {cue,reduced,controls:h('details',null,h('summary',null,'צליל ותנועה'),
    h('button',{onClick:()=>enable(volume?0:40)},volume?'השתקה':'הפעלת צליל'),
    h('label',null,'עוצמה',h('input',{type:'range',value:volume,min:0,max:100,onChange:e=>enable(Number(e.target.value))})),
    h('label',null,h('input',{type:'checkbox',checked:reduced,onChange:e=>setReduced(e.target.checked)}),'הפחתת תנועה'))};
}
