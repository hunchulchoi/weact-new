import 'server-only';
import type {ScheduleSaveInput} from '@/contracts/schedules';
import {ScheduleSource} from './schedule-source';
import {scheduleInputValue,scheduleJson} from './schedule-input';
import {CmsSourceError} from './wordpress-source';
import {selectSourceCookie} from './source-session';
import {loadConfig} from './config';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
const invalid=()=>new CmsSourceError('INVALID_REQUEST',400);
function method(request:Request,allow:string):Response{return new Response(request.method==='HEAD'?null:JSON.stringify({error:{code:'INVALID_REQUEST',message:allow+' 요청만 지원합니다.'}}),{status:405,headers:{...headers,Allow:allow,'Content-Type':'application/json'}});}
export const scheduleListMethodNotAllowed=(request:Request)=>method(request,'GET');
export const scheduleSaveMethodNotAllowed=(request:Request)=>method(request,'POST');
async function body(request:Request):Promise<ScheduleSaveInput>{
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')??''))throw invalid();const length=request.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>32768))throw invalid();
 const reader=request.body?.getReader();if(!reader)throw invalid();let timer:ReturnType<typeof setTimeout>|undefined,rejectAbort!:(error:unknown)=>void;
 const deadline=new Promise<never>((_,reject)=>{rejectAbort=reject;timer=setTimeout(()=>reject(new CmsSourceError('SOURCE_UNAVAILABLE',503)),5000);});
 const abort=()=>rejectAbort(new CmsSourceError('SOURCE_UNAVAILABLE',503));request.signal.addEventListener('abort',abort,{once:true});let size=0;const chunks:Uint8Array[]=[];
 try{if(request.signal.aborted)throw new CmsSourceError('SOURCE_UNAVAILABLE',503);for(;;){const part=await Promise.race([reader.read(),deadline]);if(part.done)break;size+=part.value.byteLength;if(size>32768)throw invalid();chunks.push(part.value);}}
 finally{clearTimeout(timer);request.signal.removeEventListener('abort',abort);void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{/* Pending reads must not delay a fixed error response. */}}
 if(length!==null&&Number(length)!==size)throw invalid();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}try{return scheduleInputValue(scheduleJson(bytes));}catch{throw invalid();}
}
async function handle(request:Request,save:boolean):Promise<Response>{
 if(request.method!==(save?'POST':'GET'))return method(request,save?'POST':'GET');
 try{const cookie=selectSourceCookie(request.headers.get('Cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const url=new URL(request.url);if(url.pathname!==(save?'/api/cms/schedules/save':'/api/cms/schedules')||url.search||url.hash)throw invalid();const config=loadConfig();
  if(save){const site=request.headers.get('Sec-Fetch-Site');if(request.headers.get('Origin')!==config.publicOrigin||(site!==null&&site!=='same-origin'))throw new CmsSourceError('FORBIDDEN',403);}
  const input=save?await body(request):undefined;request.signal.throwIfAborted();const source=new ScheduleSource(config.sourceOrigin),{session}=await source.authenticate(cookie);request.signal.throwIfAborted();
  return Response.json(save?await source.save(session,input!):await source.list(session),{headers});
 }catch(error){const safe=error instanceof CmsSourceError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers});}
}
export const scheduleListRequest=(request:Request)=>handle(request,false);
export const scheduleSaveRequest=(request:Request)=>handle(request,true);
