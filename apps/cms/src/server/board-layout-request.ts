import 'server-only';
import {BoardLayoutSource} from './board-layout-source';
import {boardLayoutSaveInput} from '@/contracts/board-layouts';
import {clientPermissionsJson} from './client-permissions-value';
const MAX_BYTES=8192;
import {selectSourceCookie} from './source-session';
import {loadConfig} from './config';
import {CmsSourceError} from './wordpress-source';
const HEADERS={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
const handled=new WeakSet<ReadableStream>();
function cancelBody(body:ReadableStream|null){if(!body||handled.has(body))return;handled.add(body);try{void body.cancel().catch(()=>{});}catch{/* Cleanup cannot replace a result. */}}
async function readInput(request:Request,signal:AbortSignal):Promise<unknown>{
 const invalid=()=>new Error('Invalid board layout input');
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')??''))throw invalid();
 const encoding=request.headers.get('Content-Encoding')?.trim().toLowerCase();if(encoding&&encoding!=='identity')throw invalid();
 const length=request.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_BYTES))throw invalid();
 if(signal.aborted||!request.body)throw invalid();const reader=request.body.getReader();handled.add(request.body);
 let rejectAbort!:(error:Error)=>void;const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});const abort=()=>rejectAbort(invalid());signal.addEventListener('abort',abort,{once:true});
 const chunks:Uint8Array[]=[];let size=0;
 try{
  for(;;){if(signal.aborted)throw invalid();const part=await Promise.race([reader.read(),aborted]);if(signal.aborted)throw invalid();if(part.done)break;if(!(part.value instanceof Uint8Array))throw invalid();size+=part.value.byteLength;if(size>MAX_BYTES||(length!==null&&size>Number(length)))throw invalid();chunks.push(part.value.slice());}
  if(length!==null&&size!==Number(length))throw invalid();const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}return clientPermissionsJson(bytes);
 }finally{signal.removeEventListener('abort',abort);try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
}

function method(request:Request,allow:'GET'|'POST'):Response{
 return new Response(request.method==='HEAD'?null:JSON.stringify({error:{code:'INVALID_REQUEST',message:allow+' 요청만 지원합니다.'}}),{status:405,headers:{...HEADERS,Allow:allow,'Content-Type':'application/json'}});
}
export const boardLayoutsMethodNotAllowed=(request:Request)=>method(request,'GET');
export const boardLayoutSaveMethodNotAllowed=(request:Request)=>method(request,'POST');
/** Native presentation settings only; cookies and write grants stay on the server. */
async function handle(request:Request,save:boolean):Promise<Response>{
 const allow=save?'POST':'GET';if(request.method!==allow)return method(request,allow);
 const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
 let rejectAbort!:(error:CmsSourceError)=>void;
 const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
 const abort=()=>{controller.abort();rejectAbort(new CmsSourceError('SOURCE_UNAVAILABLE',503));};
 request.signal.addEventListener('abort',abort,{once:true});timer=setTimeout(abort,10000);
 const operation=(async()=>{
  const check=()=>{if(controller.signal.aborted||request.signal.aborted)throw new CmsSourceError('SOURCE_UNAVAILABLE',503);};check();
  const cookie=selectSourceCookie(request.headers.get('Cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const config=loadConfig(),site=request.headers.get('Sec-Fetch-Site');
  if(save&&(request.headers.get('Origin')!==config.publicOrigin||(site!==null&&site!=='same-origin')))throw new CmsSourceError('FORBIDDEN',403);
  const url=new URL(request.url);if(url.pathname!==(save?'/api/cms/board-layouts/save':'/api/cms/board-layouts')||url.search||url.hash||request.url.includes('?'))throw new CmsSourceError('INVALID_REQUEST',400);
  const source=new BoardLayoutSource(config.sourceOrigin);
  if(!save){const result=await source.read(cookie,controller.signal);check();return Response.json(result,{headers:HEADERS});}
  if(!config.writesEnabled)throw new CmsSourceError('WRITE_DISABLED',503);
  const bodyTimer=setTimeout(abort,5000);let input;
  try{input=boardLayoutSaveInput(await readInput(request,controller.signal));}catch{check();throw new CmsSourceError('INVALID_REQUEST',400);}finally{clearTimeout(bodyTimer);}
  check();const result=await source.save(cookie,input,controller.signal);check();
  return Response.json(result,{headers:HEADERS});
 })();
 try{return await Promise.race([operation,aborted]);}
 catch(error){const safe=error instanceof CmsSourceError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);return Response.json({error:{code:safe.code,message:safe.status===422?'변경된 표시 설정이 없습니다.':safe.message}},{status:safe.status,headers:HEADERS});}
 finally{clearTimeout(timer);request.signal.removeEventListener('abort',abort);controller.abort();cancelBody(request.body);}
}
export const boardLayoutsRequest=(request:Request)=>handle(request,false);
export const boardLayoutSaveRequest=(request:Request)=>handle(request,true);
