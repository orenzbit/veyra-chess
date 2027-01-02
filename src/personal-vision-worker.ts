import {personalCards} from './personal-vision.js';

// Parse the bounded local archive outside the animation and timer thread.
const rulesPath:string='/vendor/veyra-rules/chess-compat.js';
self.onmessage=async({data})=>{
  try{
    const {Chess}=await import(rulesPath);
    self.postMessage(personalCards(Chess,data.userKey,data.local,data.remote));
  }catch{self.postMessage([])}
};
