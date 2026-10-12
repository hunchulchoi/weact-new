import {CmsScheduleServiceError} from '../application/owned-cms-schedule-service';
import {CmsSessionError} from '../application/cms-session-resolver';
import {scheduleInputValue,scheduleJson} from './schedule-input';
import {ownedCmsScheduleRuntime} from './owned-cms-schedule-runtime';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';
import {loadNativeCmsConfig} from './native-cms-config';
import {ownedCmsRequestUrl} from './owned-cms-origin';

const HEADERS={'Cache-Control':'private, no-store','Pragma':'no-cache','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
const error=(status:number,code:string,extra:HeadersInit={})=>Response.json({error:{code}},{status,headers:{...HEADERS,...extra}});
const invalid=()=>new CmsScheduleServiceError('INVALID_REQUEST');
function method(request:Request,allow:string){return request.method==='HEAD'?new Response(null,{status:405,headers:{...HEADERS,Allow:allow}}):error(405,'METHOD_NOT_ALLOWED',{Allow:allow});}
export const scheduleListMethodNotAllowed=(request:Request)=>method(request,'GET');
export const scheduleSaveMethodNotAllowed=(request:Request)=>method(request,'POST');
async function body(request:Request){
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')??''))throw invalid();const length=request.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>32768))throw invalid();
 const reader=request.body?.getReader();if(!reader)throw invalid();let size=0,timer:ReturnType<typeof setTimeout>|undefined,rejectAbort!:(error:unknown)=>void;const chunks:Uint8Array[]=[];
 const deadline=new Promise<never>((_,reject)=>{rejectAbort=reject;timer=setTimeout(()=>reject(new CmsScheduleServiceError('SOURCE_UNAVAILABLE')),5000);});
 const aborted=()=>rejectAbort(new CmsScheduleServiceError('SOURCE_UNAVAILABLE'));request.signal.addEventListener('abort',aborted,{once:true});
 try{for(;;){if(request.signal.aborted)throw new CmsScheduleServiceError('SOURCE_UNAVAILABLE');const part=await Promise.race([reader.read(),deadline]);if(part.done)break;size+=part.value.byteLength;if(size>32768)throw invalid();chunks.push(part.value);}}
 finally{clearTimeout(timer);request.signal.removeEventListener('abort',aborted);void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{/* Finish the bounded request response. */}}
 if(length!==null&&Number(length)!==size)throw invalid();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}try{return scheduleInputValue(scheduleJson(bytes));}catch{throw invalid();}
}
async function handle(request:Request,save:boolean):Promise<Response>{
 if(request.method!==(save?'POST':'GET'))return method(request,save?'POST':'GET');
 try{
  const config=loadNativeCmsConfig(),url=ownedCmsRequestUrl(request,config.publicOrigin,{allowLoopbackHttp:true});if(!url||url.pathname!==(save?'/api/cms/schedules/save':'/api/cms/schedules')||url.search||url.hash)throw invalid();
  if(save&&(request.headers.get('Origin')!==config.publicOrigin||(request.headers.get('Sec-Fetch-Site')!==null&&request.headers.get('Sec-Fetch-Site')!=='same-origin')))return error(403,'ORIGIN_FORBIDDEN');
  const token=readOwnedCmsSessionToken(request);if(!token)return error(401,'AUTH_REQUIRED');const input=save?await body(request):undefined;if(request.signal.aborted)throw new CmsScheduleServiceError('SOURCE_UNAVAILABLE');
  const result=save?await ownedCmsScheduleRuntime.save(token,input):await ownedCmsScheduleRuntime.list(token);return Response.json(result,{headers:HEADERS});
 }catch(e){if(e instanceof CmsSessionError)return error(e.status,e.code);if(e instanceof CmsScheduleServiceError)return error(e.status,e.code);return error(503,'SOURCE_UNAVAILABLE');}
}
export const scheduleListRequest=(request:Request)=>handle(request,false);
export const scheduleSaveRequest=(request:Request)=>handle(request,true);
