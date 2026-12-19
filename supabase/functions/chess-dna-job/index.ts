// Deployment bundles scripts/dna-job-handler.mjs as job.mjs with esbuild.
// GitHub OIDC is checked in handler before any database operation.
import {handler} from './job.mjs';
Deno.serve(async request=>{
  if(request.method!=='POST'||!request.headers.has('x-veyra-job'))return new Response(null,{status:403});
  if(Number(request.headers.get('content-length'))>1048576)return new Response(null,{status:413});
  const result=await handler({httpMethod:'POST',headers:{'x-veyra-job':request.headers.get('x-veyra-job')},body:await request.text()});
  return new Response(result.body,{status:result.statusCode,headers:{'content-type':'application/json','cache-control':'no-store'}});
});
