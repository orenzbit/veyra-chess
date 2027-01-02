// SPDX-License-Identifier: MIT
import {createOpeningDetector} from './personal-opening-detect.js';

async function asset(path:string) {
  const res=await fetch('/data/'+path+'.json');
  if(!res.ok)throw Error('Missing local catalog');
  return res.json();
}

self.onmessage=async event=>{
  try {
    const rules='/vendor/veyra-rules/chess-compat.js';
    const [graph,bots,{Chess}]=await Promise.all([asset('opening-positions'),asset('bots/index'),import(rules)]);
    const detect=createOpeningDetector(graph,bots,Chess);
    self.postMessage(event.data.map(detect));
  }catch{self.postMessage(null);}
};
