import 'server-only';
import {AnimalManagementServiceError} from '../application/animal-management-service';
import {CmsSessionError} from '../application/cms-session-resolver';
import {EMPTY_ANIMAL_FILTERS} from '@/contracts/domain-animals';
import {readAnimalStateJson,cancelAnimalStateBody} from './animal-state-json';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';
import {animalManagementRuntime} from './animal-management-runtime';
import {loadNativeCmsConfig} from './native-cms-config';

const HEADERS={'Cache-Control':'private, no-store','Pragma':'no-cache','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const error=(status:number,code:string,extra:HeadersInit={})=>Response.json({error:{code}},{status,headers:{...HEADERS,...extra}});
const method=(allow:string)=>(_request:Request)=>error(405,'METHOD_NOT_ALLOWED',{Allow:allow});
export const animalGetNotAllowed=method('GET');
export const animalPostNotAllowed=method('POST');

async function jsonBody(request:Request,maxBytes:number):Promise<unknown>{
 const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
 const abort=()=>controller.abort();request.signal.addEventListener('abort',abort,{once:true});
 const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new AnimalManagementServiceError('SOURCE_UNAVAILABLE'));},5000);});
 try{
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type')??''))throw new AnimalManagementServiceError('INVALID_REQUEST');
  const encoding=request.headers.get('Content-Encoding');if(encoding&&encoding.toLowerCase()!=='identity')throw new AnimalManagementServiceError('INVALID_REQUEST');
  const length=request.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>maxBytes))throw new AnimalManagementServiceError('INVALID_REQUEST');
  const read=readAnimalStateJson(request,controller.signal,maxBytes);
  return await Promise.race([read,deadline]);
 }catch(cause){if(cause instanceof AnimalManagementServiceError)throw cause;if(request.signal.aborted)throw new AnimalManagementServiceError('SOURCE_UNAVAILABLE');throw new AnimalManagementServiceError('INVALID_REQUEST');}
 finally{clearTimeout(timer);request.signal.removeEventListener('abort',abort);controller.abort();cancelAnimalStateBody(request.body);}
}
function filters(request:Request){
 const url=new URL(request.url);const raw:Record<string,unknown>={...EMPTY_ANIMAL_FILTERS};const mapping:Record<string,string>={q:'q',offset:'offset',protection:'protection',protection_status:'protection',adoption:'adoption',adoption_status:'adoption',application:'application',application_status:'application',publication:'publication',publication_status:'publication',publicTab:'publicTab',public_tab:'publicTab'};const seen=new Set<string>();
 for(const [key,value] of url.searchParams){const target=mapping[key];if(!target||seen.has(target))throw new AnimalManagementServiceError('INVALID_REQUEST');seen.add(target);if(target==='offset'){if(!/^(?:0|[1-9][0-9]*)$/.test(value))throw new AnimalManagementServiceError('INVALID_REQUEST');raw.offset=Number(value);}else raw[target]=value;}
 return raw;
}
function token(request:Request){const value=readOwnedCmsSessionToken(request);if(!value)throw new AnimalManagementServiceError('AUTH_REQUIRED');return value;}
function verifyUrl(request:Request,expectedPath?:string){const config=loadNativeCmsConfig(),url=new URL(request.url);if(url.origin!==config.publicOrigin||expectedPath&&url.pathname!==expectedPath||url.hash)throw new AnimalManagementServiceError('INVALID_REQUEST');return config;}
function writeOrigin(request:Request,origin:string){return request.headers.get('Origin')===origin&&(request.headers.get('Sec-Fetch-Site')===null||request.headers.get('Sec-Fetch-Site')==='same-origin');}
function responseError(cause:unknown){if(cause instanceof CmsSessionError)return error(cause.status,cause.code);if(cause instanceof AnimalManagementServiceError)return error(cause.status,cause.code);return error(503,'SOURCE_UNAVAILABLE');}

/** Native Next session + PostgreSQL animal list/detail endpoint. */
export async function animalManagementReadRequest(request:Request):Promise<Response>{
 if(request.method!=='GET')return animalGetNotAllowed(request);
 try{
  const config=verifyUrl(request),url=new URL(request.url),base='/api/cms/animals';let result;
  if(url.pathname===base)result=await animalManagementRuntime.list(token(request),filters(request));
  else{const match=new RegExp('^'+base+'/('+UUID+')$').exec(url.pathname);if(!match||url.search)throw new AnimalManagementServiceError('INVALID_REQUEST');result=await animalManagementRuntime.detail(token(request),match[1]!);}
  return Response.json(result,{headers:HEADERS});
 }catch(cause){return responseError(cause);}
}

export async function animalManagementHistoryRequest(request:Request):Promise<Response>{
 if(request.method!=='GET')return animalGetNotAllowed(request);
 try{
  verifyUrl(request);const url=new URL(request.url),match=new RegExp('^/api/cms/animals/('+UUID+')/history$').exec(url.pathname),query=Array.from(url.searchParams);
  if(!match||query.length!==1||query[0]![0]!=='version'||!/^[1-9][0-9]{0,15}$/.test(query[0]![1]))throw new AnimalManagementServiceError('INVALID_REQUEST');
  return Response.json(await animalManagementRuntime.history(token(request),match[1]!,Number(query[0]![1])),{headers:HEADERS});
 }catch(cause){return responseError(cause);}
}

async function save(request:Request,kind:'name'|'state'){
 if(request.method!=='POST')return animalPostNotAllowed(request);
 try{
  const config=verifyUrl(request);if(!writeOrigin(request,config.publicOrigin))return error(403,'ORIGIN_FORBIDDEN');
  const url=new URL(request.url),match=new RegExp('^/api/cms/animals/('+UUID+')/'+kind+'$').exec(url.pathname);if(!match||url.search)throw new AnimalManagementServiceError('INVALID_REQUEST');
  const input=await jsonBody(request,kind==='name'?4096:8192);const currentToken=token(request);
  const result=kind==='name'?await animalManagementRuntime.saveName(currentToken,match[1]!,input):await animalManagementRuntime.saveState(currentToken,match[1]!,input);
  return Response.json(result,{headers:HEADERS});
 }catch(cause){return responseError(cause);}
}
export const animalManagementNameRequest=(request:Request)=>save(request,'name');
export const animalManagementStateRequest=(request:Request)=>save(request,'state');
