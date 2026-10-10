import 'server-only';
import {animalNameMutationInput,type AnimalNameMutationInput} from '@/contracts/domain-animal-mutation';
import {AnimalNameSource} from './animal-name-source';
import {animalNameJson} from './animal-name-json';
import {animalId} from './animal-value';
import {selectSourceCookie} from './source-session';
import {loadConfig} from './config';
import {CmsSourceError} from './wordpress-source';
const HEADERS={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
const invalid=()=>new CmsSourceError('INVALID_REQUEST',400);
async function inputBody(request:Request):Promise<AnimalNameMutationInput>{
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')??''))throw invalid();
 const length=request.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>4096))throw invalid();
 const reader=request.body?.getReader();if(!reader)throw invalid();let timer:ReturnType<typeof setTimeout>|undefined;
 let rejectAbort!:(reason:unknown)=>void;
 const deadline=new Promise<never>((_,reject)=>{rejectAbort=reject;timer=setTimeout(()=>reject(new CmsSourceError('SOURCE_UNAVAILABLE',503)),5000);});
 const abort=()=>rejectAbort(new CmsSourceError('SOURCE_UNAVAILABLE',503));request.signal.addEventListener('abort',abort,{once:true});
 const chunks:Uint8Array[]=[];let size=0;
 try{
  if(request.signal.aborted)throw new CmsSourceError('SOURCE_UNAVAILABLE',503);
  for(;;){const part=await Promise.race([reader.read(),deadline]);if(part.done)break;size+=part.value.byteLength;if(size>4096)throw invalid();chunks.push(part.value);}
 }finally{clearTimeout(timer);request.signal.removeEventListener('abort',abort);void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{/* Pending reads must not delay the fixed error response. */}}
 if(length!==null&&Number(length)!==size)throw invalid();
 const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
 try{return animalNameMutationInput(animalNameJson(bytes));}catch{throw invalid();}
}
export function animalNameMethodNotAllowed(request:Request):Response{
 const response=Response.json({error:{code:'INVALID_REQUEST',message:'POST 요청만 지원합니다.'}},{status:405,headers:{...HEADERS,Allow:'POST'}});
 return request.method==='HEAD'?new Response(null,{status:405,headers:response.headers}):response;
}
export async function animalNameRequest(request:Request):Promise<Response>{
 if(request.method!=='POST')return animalNameMethodNotAllowed(request);
 try{
  const cookie=selectSourceCookie(request.headers.get('Cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const config=loadConfig(),site=request.headers.get('Sec-Fetch-Site');
  if(request.headers.get('Origin')!==config.publicOrigin||(site!==null&&site!=='same-origin'))throw new CmsSourceError('FORBIDDEN',403);
  const url=new URL(request.url),match=/^\/api\/cms\/animals\/([^/]+)\/name$/.exec(url.pathname);
  if(!match||!animalId(match[1])||url.search||url.hash)throw invalid();
  if(!config.writesEnabled)throw new CmsSourceError('WRITE_DISABLED',503);
  const input=await inputBody(request);request.signal.throwIfAborted();
  const source=new AnimalNameSource(config.sourceOrigin),{session}=await source.authenticate(cookie);request.signal.throwIfAborted();
  return Response.json(await source.saveName(session,match[1],input),{headers:HEADERS});
 }catch(error){const safe=error instanceof CmsSourceError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:HEADERS});}
}
