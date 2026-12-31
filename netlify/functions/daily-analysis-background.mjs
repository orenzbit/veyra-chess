import {authorized,runDaily} from './lib/daily-analysis-runner.mjs';
export async function handler(event){
  if(!authorized(event,process.env,Date.now())) return {statusCode:404,body:''};
  try {
    const counts=await runDaily();
    console.info('Daily analysis totals',counts);
    if(counts.failed) throw Error();
    return {statusCode:200,body:''};
  } catch {
    throw Error('Daily analysis incomplete');
  }
}
