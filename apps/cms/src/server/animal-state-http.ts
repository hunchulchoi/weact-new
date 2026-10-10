import 'server-only';
import {animalStateMutationInput} from '@/contracts/domain-animal-state';
import {AnimalStateSource} from './animal-state-source';
import {readAnimalStateJson,cancelAnimalStateBody} from './animal-state-json';
import {animalId} from './animal-value';
import {selectSourceCookie} from './source-session';
import {loadConfig} from './config';
import {CmsSourceError} from './wordpress-source';
const HEADERS={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
export function animalStateMethodNotAllowed(request:Request):Response{
 return new Response(request.method==='HEAD'?null:JSON.stringify({error:{code:'INVALID_REQUEST',message:'POST 요청만 지원합니다.'}}),{status:405,headers:{...HEADERS,Allow:'POST','Content-Type':'application/json'}});
}
export async function animalStateRequest(request:Request):Promise<Response>{
 if(request.method!=='POST')return animalStateMethodNotAllowed(request);
 const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
 let rejectAbort!:(error:CmsSourceError)=>void;
 const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
 const abort=()=>{controller.abort();rejectAbort(new CmsSourceError('SOURCE_UNAVAILABLE',503));};
 request.signal.addEventListener('abort',abort,{once:true});timer=setTimeout(abort,30000);
 const operation=(async()=>{
  const check=()=>{if(controller.signal.aborted||request.signal.aborted)throw new CmsSourceError('SOURCE_UNAVAILABLE',503);};check();
  const cookie=selectSourceCookie(request.headers.get('Cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const config=loadConfig(),site=request.headers.get('Sec-Fetch-Site');
  if(request.headers.get('Origin')!==config.publicOrigin||(site!==null&&site!=='same-origin'))throw new CmsSourceError('FORBIDDEN',403);
  const url=new URL(request.url),match=/^\/api\/cms\/animals\/([^/]+)\/state$/.exec(url.pathname);
  if(!match||!animalId(match[1])||url.search||url.hash)throw new CmsSourceError('INVALID_REQUEST',400);
  if(!config.writesEnabled)throw new CmsSourceError('WRITE_DISABLED',503);
  const bodyTimer=setTimeout(abort,5000);let input;
  try{input=animalStateMutationInput(await readAnimalStateJson(request,controller.signal,8192));}catch{check();throw new CmsSourceError('INVALID_REQUEST',400);}finally{clearTimeout(bodyTimer);}
  check();const source=new AnimalStateSource(config.sourceOrigin),{session}=await source.authenticate(cookie);check();
  const result=await source.saveState(session,match[1],input,controller.signal);check();return Response.json(result,{headers:HEADERS});
 })();
 try{return await Promise.race([operation,aborted]);}
 catch(error){const safe=error instanceof CmsSourceError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);return Response.json({error:{code:safe.code,message:safe.status===422?'현재 상태에서 적용할 변경이 없습니다.':safe.message}},{status:safe.status,headers:HEADERS});}
 finally{clearTimeout(timer);request.signal.removeEventListener('abort',abort);controller.abort();cancelAnimalStateBody(request.body);}
}
