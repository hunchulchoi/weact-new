import 'server-only';
import {CmsSessionError} from '@/application/cms-session-resolver';
import type {OwnedSessionProof} from '@/contracts/owned-cms-session';
import type {ClientAccountChangeInput} from '@/contracts/client-account-change';
import type {ClientAccountMutationResult} from '@/contracts/client-account-mutation';
import type {ClientPermissionChangeInput} from '@/contracts/client-permission-change';
import type {ClientPermissionMutationResult} from '@/contracts/client-permission-mutation';
import {ClientManagementRepositoryError} from '@/infrastructure/postgres-client-management-repository';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';
import {ownedCmsPublicOrigin} from './owned-cms-origin';
import {clientAccountChangeInput,clientAccountChangeJson,CLIENT_ACCOUNT_CHANGE_MAX_BYTES} from './client-account-change-input';
import {clientPermissionChangeInput,clientPermissionChangeJson,CLIENT_PERMISSION_CHANGE_MAX_BYTES} from './client-permission-change-input';

type Mode='accounts'|'permissions';
type Input=ClientAccountChangeInput|ClientPermissionChangeInput;
type Result=ClientAccountMutationResult|ClientPermissionMutationResult;
const HEADERS={'Cache-Control':'private, no-store','Pragma':'no-cache',Vary:'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
function response(status:number,code:string,extra:HeadersInit={}):Response{return Response.json({error:{code}},{status,headers:{...HEADERS,...extra}});}
function failure(error:unknown):Response{
 if(error instanceof CmsSessionError)return response(error.status,error.code);
 if(error instanceof ClientManagementRepositoryError){const status={FORBIDDEN:403,CONFLICT:409,INVALID_REQUEST:400,SOURCE_UNAVAILABLE:503}[error.code];return response(status,error.code);}
 return response(503,'SOURCE_UNAVAILABLE');
}
async function boundedJson(request:Request,maxBytes:number,signal:AbortSignal):Promise<Uint8Array>{
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type')??''))throw new Error('invalid');
 const encoding=request.headers.get('content-encoding')?.trim().toLowerCase();if(encoding&&encoding!=='identity')throw new Error('invalid');
 const declared=request.headers.get('content-length');if(declared!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(declared)||Number(declared)>maxBytes))throw new Error('invalid');
 if(!request.body||signal.aborted)throw new Error('invalid');const reader=request.body.getReader(),chunks:Uint8Array[]=[];let size=0;
 let onAbort!:()=>void;const aborted=new Promise<never>((_,reject)=>{onAbort=()=>reject(new Error('aborted'));signal.addEventListener('abort',onAbort,{once:true});});
 try{for(;;){const part=await Promise.race([reader.read(),aborted]);if(signal.aborted)throw new Error('aborted');if(part.done)break;if(!(part.value instanceof Uint8Array))throw new Error('invalid');size+=part.value.byteLength;if(size>maxBytes||declared!==null&&size>Number(declared))throw new Error('invalid');chunks.push(part.value.slice());}
  if(size===0||declared!==null&&size!==Number(declared))throw new Error('invalid');const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}return bytes;
 }finally{signal.removeEventListener('abort',onAbort);try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
}
export function createClientManagementMutationNativeHandler(options:{publicOrigin:string;writesEnabled:boolean;resolve:(token:string)=>Promise<OwnedSessionProof>;change:(proof:{actorId:string;identityVersion:string},mode:Mode,input:Input)=>Promise<Result>}){
 const origin=ownedCmsPublicOrigin(options.publicOrigin);
 return async(request:Request,mode:Mode):Promise<Response>=>{
  if(request.method!=='POST')return response(405,'METHOD_NOT_ALLOWED',{Allow:'POST'});
  const abort=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  const stop=()=>abort.abort();request.signal.addEventListener('abort',stop,{once:true});timer=setTimeout(stop,10_000);
  try{
   const path=`/api/cms/client-${mode}/change`,url=new URL(request.url);
   if(url.origin!==origin||url.pathname!==path||url.search||url.hash||request.url.includes('?'))return response(400,'INVALID_REQUEST');
   if(request.headers.get('origin')!==origin||request.headers.get('sec-fetch-site')==='cross-site')return response(403,'ORIGIN_FORBIDDEN');
   const token=readOwnedCmsSessionToken(request);if(!token)return response(401,'AUTH_REQUIRED');
   if(!options.writesEnabled)return response(503,'WRITE_DISABLED');
   const proof=await options.resolve(token);if(abort.signal.aborted)return response(503,'SOURCE_UNAVAILABLE');
   let input:Input;
   try{const bytes=await boundedJson(request,mode==='accounts'?CLIENT_ACCOUNT_CHANGE_MAX_BYTES:CLIENT_PERMISSION_CHANGE_MAX_BYTES,abort.signal);const raw=mode==='accounts'?clientAccountChangeJson(bytes):clientPermissionChangeJson(bytes);input=mode==='accounts'?clientAccountChangeInput(raw):clientPermissionChangeInput(raw);}
   catch{return response(400,'INVALID_REQUEST');}
   if(abort.signal.aborted)return response(503,'SOURCE_UNAVAILABLE');
   const result=await options.change({actorId:proof.actorId,identityVersion:proof.identityVersion},mode,input);
   if(abort.signal.aborted)return response(503,'SOURCE_UNAVAILABLE');
   return Response.json(result,{status:200,headers:HEADERS});
  }catch(error){return failure(error);}
  finally{clearTimeout(timer);request.signal.removeEventListener('abort',stop);abort.abort();}
 };
}
