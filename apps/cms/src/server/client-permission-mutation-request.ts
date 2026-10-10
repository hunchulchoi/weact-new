import 'server-only';
import {ClientPermissionMutationHttp} from './client-permission-mutation-http';
import {clientPermissionChangeInput,clientPermissionChangeJson,CLIENT_PERMISSION_CHANGE_MAX_BYTES} from './client-permission-change-input';
import {selectSourceCookie} from './source-session';
import {loadConfig} from './config';
import {CmsSourceError} from './wordpress-source';
const HEADERS={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
const handled=new WeakSet<ReadableStream>();
function cancelBody(body:ReadableStream|null){if(!body||handled.has(body))return;handled.add(body);try{void body.cancel().catch(()=>{});}catch{/* Cleanup cannot replace a result. */}}
async function readInput(request:Request,signal:AbortSignal):Promise<unknown>{
 const invalid=()=>new Error('Invalid permission input');
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')??''))throw invalid();
 const encoding=request.headers.get('Content-Encoding')?.trim().toLowerCase();if(encoding&&encoding!=='identity')throw invalid();
 const length=request.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>CLIENT_PERMISSION_CHANGE_MAX_BYTES))throw invalid();
 if(signal.aborted||!request.body)throw invalid();const reader=request.body.getReader();handled.add(request.body);
 let rejectAbort!:(error:Error)=>void;const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});const abort=()=>rejectAbort(invalid());signal.addEventListener('abort',abort,{once:true});
 const chunks:Uint8Array[]=[];let size=0;
 try{
  for(;;){if(signal.aborted)throw invalid();const part=await Promise.race([reader.read(),aborted]);if(signal.aborted)throw invalid();if(part.done)break;if(!(part.value instanceof Uint8Array))throw invalid();size+=part.value.byteLength;if(size>CLIENT_PERMISSION_CHANGE_MAX_BYTES||(length!==null&&size>Number(length)))throw invalid();chunks.push(part.value.slice());}
  if(length!==null&&size!==Number(length))throw invalid();const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}return clientPermissionChangeJson(bytes);
 }finally{signal.removeEventListener('abort',abort);try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
}

export function clientPermissionMutationMethodNotAllowed(request:Request):Response{
 return new Response(request.method==='HEAD'?null:JSON.stringify({error:{code:'INVALID_REQUEST',message:'POST 요청만 지원합니다.'}}),{status:405,headers:{...HEADERS,Allow:'POST','Content-Type':'application/json'}});
}
/** Closed Stage gate; native fixture ownership and reauthentication stay native. */
export async function clientPermissionMutationRequest(request:Request):Promise<Response>{
 if(request.method!=='POST')return clientPermissionMutationMethodNotAllowed(request);
 const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
 let rejectAbort!:(error:CmsSourceError)=>void;
 const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
 const abort=()=>{controller.abort();rejectAbort(new CmsSourceError('SOURCE_UNAVAILABLE',503));};
 request.signal.addEventListener('abort',abort,{once:true});timer=setTimeout(abort,10000);
 const operation=(async()=>{
  const check=()=>{if(controller.signal.aborted||request.signal.aborted)throw new CmsSourceError('SOURCE_UNAVAILABLE',503);};check();
  const cookie=selectSourceCookie(request.headers.get('Cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const config=loadConfig(),site=request.headers.get('Sec-Fetch-Site');
  if(request.headers.get('Origin')!==config.publicOrigin||(site!==null&&site!=='same-origin'))throw new CmsSourceError('FORBIDDEN',403);
  const url=new URL(request.url);if(url.pathname!=='/api/cms/client-permissions/change'||url.search||url.hash||request.url.includes('?'))throw new CmsSourceError('INVALID_REQUEST',400);
  if(!config.writesEnabled)throw new CmsSourceError('WRITE_DISABLED',503);
  const bodyTimer=setTimeout(abort,5000);let input;
  try{input=clientPermissionChangeInput(await readInput(request,controller.signal));}catch{check();throw new CmsSourceError('INVALID_REQUEST',400);}finally{clearTimeout(bodyTimer);}
  check();const result=await new ClientPermissionMutationHttp(config.sourceOrigin).change(cookie,input,controller.signal);check();
  return Response.json(result,{headers:HEADERS});
 })();
 try{return await Promise.race([operation,aborted]);}
 catch(error){const safe=error instanceof CmsSourceError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);return Response.json({error:{code:safe.code,message:safe.status===422?'변경된 권한이 없습니다.':safe.message}},{status:safe.status,headers:HEADERS});}
 finally{clearTimeout(timer);request.signal.removeEventListener('abort',abort);controller.abort();cancelBody(request.body);}
}
