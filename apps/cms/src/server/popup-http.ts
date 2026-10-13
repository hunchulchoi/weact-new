import 'server-only';
import {ownedCmsRequestUrl} from './owned-cms-origin';
import {CmsSessionError} from '../application/cms-session-resolver';
import {CmsPopupServiceError} from '../application/owned-cms-popup-service';
import {ownedCmsPopupRuntime} from './owned-cms-popup-runtime';
import {readOwnedCmsSessionToken,OWNED_CMS_SESSION_COOKIE} from './owned-cms-session-http';
import {popupJson} from './popup-input';
import {popupInputValue} from './popup-input';

const HEADERS={'Cache-Control':'private, no-store','Pragma':'no-cache','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
const MAX_BODY=98304;
type List=(token:string)=>Promise<unknown>;type Save=(token:string,input:unknown)=>Promise<unknown>;
function response(status:number,code:string,extra:HeadersInit={}):Response{return Response.json({error:{code}},{status,headers:{...HEADERS,...extra}});}
function originValue(value:string){const url=new URL(value);if(url.username||url.password||url.pathname!=='/'||url.search||url.hash||!(url.protocol==='https:'||url.protocol==='http:'&&['localhost','127.0.0.1'].includes(url.hostname)))throw new Error('Invalid public origin');return url.origin;}
function configuredOrigin(){const raw=process.env.WEACT_CMS_PUBLIC_ORIGIN;if(!raw)throw new Error('Missing public origin');return originValue(raw);}
function bodyObject(value:unknown):value is Record<string,unknown>{return Boolean(value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype);}
async function boundedJson(request:Request):Promise<unknown>{
 if(request.headers.get('content-type')?.split(';',1)[0]?.trim().toLowerCase()!=='application/json')throw new Error('Invalid body');
 const declared=request.headers.get('content-length');if(declared!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(declared)||Number(declared)>MAX_BODY))throw new Error('Invalid body');
 const reader=request.body?.getReader();if(!reader)throw new Error('Invalid body');let timer:ReturnType<typeof setTimeout>|undefined,rejectTimeout:((error:unknown)=>void)|undefined;
 try{const timeout=new Promise<never>((_,reject)=>{rejectTimeout=reject;timer=setTimeout(()=>reject(new Error('body timeout')),5000);});const bytes:Uint8Array[]=[];let size=0;
  if(request.signal.aborted)throw new Error('aborted');const onAbort=()=>rejectTimeout?.(new Error('aborted'));request.signal.addEventListener('abort',onAbort,{once:true});
  try{for(;;){const part=await Promise.race([reader.read(),timeout]);if(request.signal.aborted)throw new Error('aborted');if(part.done)break;if(!(part.value instanceof Uint8Array))throw new Error('invalid chunk');size+=part.value.byteLength;if(size>MAX_BODY)throw new Error('too large');bytes.push(part.value);}}finally{request.signal.removeEventListener('abort',onAbort);}
  if(!size||declared!==null&&Number(declared)!==size)throw new Error('invalid length');const joined=new Uint8Array(size);let at=0;for(const part of bytes){joined.set(part,at);at+=part.byteLength;}return popupJson(joined);
 }finally{clearTimeout(timer);try{void reader.cancel().catch(()=>{});}catch{/* bounded response wins */}try{reader.releaseLock();}catch{/* do not wait for a stalled body */}}
}
function code(error:unknown){if(error instanceof CmsPopupServiceError)return {status:error.status,code:error.code};if(error instanceof CmsSessionError)return {status:error.status,code:error.code};return {status:503,code:'SOURCE_UNAVAILABLE'};}
function checkOrigin(request:Request,origin:string,write:boolean){const supplied=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');if(write&&supplied!==origin||!write&&supplied!==null&&supplied!==origin||site==='cross-site')return false;return true;}
export function createPopupHandlers(options:{publicOrigin:string;list:List;save:Save}){
 const origin=originValue(options.publicOrigin);
 async function list(request:Request):Promise<Response>{
  if(request.method!=='GET')return response(405,'METHOD_NOT_ALLOWED',{Allow:'GET'});
  const url=ownedCmsRequestUrl(request,origin,{allowLoopbackHttp:true});if(!url||url.pathname!=='/api/cms/popups'||url.search||url.hash)return response(400,'INVALID_REQUEST');if(!checkOrigin(request,origin,false))return response(403,'ORIGIN_FORBIDDEN');
  const token=readOwnedCmsSessionToken(request);if(!token)return response(401,'AUTH_REQUIRED');
  try{const value=await options.list(token);if(!bodyObject(value))return response(503,'SOURCE_UNAVAILABLE');return Response.json(value,{status:200,headers:HEADERS});}catch(error){const result=code(error);return response(result.status,result.code);}
 }
 async function save(request:Request):Promise<Response>{
  if(request.method!=='POST')return response(405,'METHOD_NOT_ALLOWED',{Allow:'POST'});
  const url=ownedCmsRequestUrl(request,origin,{allowLoopbackHttp:true});if(!url||url.pathname!=='/api/cms/popups/save'||url.search||url.hash)return response(400,'INVALID_REQUEST');if(!checkOrigin(request,origin,true))return response(403,'ORIGIN_FORBIDDEN');
  const token=readOwnedCmsSessionToken(request);if(!token)return response(401,'AUTH_REQUIRED');let input:unknown;try{input=popupInputValue(await boundedJson(request));}catch{return response(400,'INVALID_REQUEST');}
  try{const value=await options.save(token,input);if(!bodyObject(value))return response(503,'SOURCE_UNAVAILABLE');return Response.json(value,{status:200,headers:HEADERS});}catch(error){const result=code(error);return response(result.status,result.code);}
 }
 return {list,save};
}
function handlers(){return createPopupHandlers({publicOrigin:configuredOrigin(),list:token=>ownedCmsPopupRuntime.list(token),save:(token,input)=>ownedCmsPopupRuntime.save(token,input)});}
export const popupListRequest=(request:Request)=>{try{return handlers().list(request);}catch{return Promise.resolve(response(503,'SOURCE_UNAVAILABLE'));}};
export const popupSaveRequest=(request:Request)=>{try{return handlers().save(request);}catch{return Promise.resolve(response(503,'SOURCE_UNAVAILABLE'));}};
export const popupListMethodNotAllowed=(request:Request)=>method(request,'GET');
export const popupSaveMethodNotAllowed=(request:Request)=>method(request,'POST');
function method(request:Request,allow:string):Response{return request.method==='GET'&&allow==='GET'||request.method==='POST'&&allow==='POST'?response(400,'INVALID_REQUEST'):request.method==='HEAD'?new Response(null,{status:405,headers:{...HEADERS,Allow:allow}}):response(405,'METHOD_NOT_ALLOWED',{Allow:allow});}
