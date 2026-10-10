import 'server-only';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {CmsSourceError,type ValidatedSourceSession} from './wordpress-source';
import {clientAccountChangeInput,CLIENT_ACCOUNT_CHANGE_MAX_BYTES} from './client-account-change-input';
import {clientAccountsValue} from './client-accounts-value';
import {clientPermissionId,clientPermissionLabel,clientPermissionsJson,CLIENT_PERMISSIONS_MAX_BYTES} from './client-permissions-value';
import type {ClientAccountPage} from '@/contracts/client-accounts';
import type {ClientAccountChangeInput} from '@/contracts/client-account-change';
import {CLIENT_ACCOUNT_MUTATION_MAX_BYTES,type ClientAccountMutationResult} from '@/contracts/client-account-mutation';
type Fetcher=(url:string,init:RequestInit)=>Promise<Response>;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
const conflict=()=>new CmsSourceError('CONFLICT',409);
function record(value:unknown,keys:readonly string[]):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)throw unavailable();const row=value as Record<string,unknown>,own=Reflect.ownKeys(row);if(own.length!==keys.length||own.some(key=>typeof key!=='string'||!keys.includes(key)))throw unavailable();return row;}
function cancel(target:{cancel():Promise<unknown>}|null|undefined){try{if(target)void target.cancel().catch(()=>{});}catch{/* Cleanup never replaces or delays the result. */}}
/** Strict current result only; credentials and native metadata never reach this DTO. */
export function clientAccountMutationValue(value:unknown,actorId:number,input:ClientAccountChangeInput):ClientAccountMutationResult{
 const row=record(value,['actorId','operation','targetId','version','mutationId','replayed']);
 if(!clientPermissionId(actorId)||row.actorId!==actorId||row.operation!==input.operation||!clientPermissionId(row.targetId)||row.targetId===actorId||input.operation==='delete'&&row.targetId!==input.targetId||typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version)||row.version===input.version||row.mutationId!==input.mutationId||typeof row.replayed!=='boolean')throw unavailable();
 return {actorId,operation:input.operation,targetId:row.targetId,version:row.version,mutationId:input.mutationId,replayed:row.replayed};
}
function members(page:ClientAccountPage,exclude:number):string{return JSON.stringify(page.clients.filter(c=>c.id!==exclude).map(({id,label,disabled,delegation})=>({id,label,disabled,delegation})));}
/** Server-only fixed-origin fixture-gated transport. Unregistered; never retries POST. */
export class ClientAccountMutationHttp{
 private readonly origin:string;private readonly writesEnabled:boolean;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){const config=loadConfig({...process.env,WEACT_API_BASE_URL:origin});this.origin=config.sourceOrigin;this.writesEnabled=config.writesEnabled;}
 async change(header:string|null,value:ClientAccountChangeInput,external?:AbortSignal):Promise<ClientAccountMutationResult>{
  const cookie=selectSourceCookie(header);if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  let input:ClientAccountChangeInput;try{input=clientAccountChangeInput(value);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
  const body=JSON.stringify(input);if(Buffer.byteLength(body)>CLIENT_ACCOUNT_CHANGE_MAX_BYTES)throw new CmsSourceError('INVALID_REQUEST',400);
  if(!this.writesEnabled)throw new CmsSourceError('WRITE_DISABLED',403);
  const controller=new AbortController(),signal=external?AbortSignal.any([controller.signal,external]):controller.signal;
  let rejectAbort!:(error:unknown)=>void;const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
  const abort=()=>rejectAbort(unavailable());signal.addEventListener('abort',abort,{once:true});const timer=setTimeout(()=>controller.abort(),5000);
  const json=async(path:string,maxBytes:number,session?:ValidatedSourceSession,post=false):Promise<unknown>=>{
   let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,disposed=false;
   const dispose=()=>{if(disposed||(!reader&&!response?.body))return;disposed=true;if(reader){cancel(reader);try{reader.releaseLock();}catch{/* Nonblocking cleanup. */}}else cancel(response?.body);};
   signal.addEventListener('abort',dispose,{once:true});
   try{
    if(signal.aborted)throw unavailable();if(session&&session.expiresAt<=Date.now())throw new CmsSourceError('AUTH_REQUIRED',401);
    const headers:Record<string,string>={Accept:'application/json',Cookie:cookie};if(session)headers['X-WP-Nonce']=session.restNonce;if(post)headers['Content-Type']='application/json';
    response=await this.fetcher(this.origin+path,{method:post?'POST':'GET',headers,credentials:'omit',cache:'no-store',redirect:'error',signal,...(post?{body}:{})});
    if(signal.aborted)throw unavailable();
    const errors={400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',422:'INVALID_REQUEST'} as const;
    if(Object.hasOwn(errors,response.status))throw new CmsSourceError(errors[response.status as keyof typeof errors],response.status);
    if(response.status===413)throw new CmsSourceError('INVALID_REQUEST',400);
    if(response.status!==200||response.redirected||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type')??''))throw unavailable();
    const encoding=response.headers.get('Content-Encoding'),compressed=encoding!==null&&encoding!=='identity';if(encoding!==null&&!['identity','gzip','br','deflate'].includes(encoding))throw unavailable();
    const length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||!Number.isSafeInteger(Number(length))||Number(length)>maxBytes))throw unavailable();
    reader=response.body?.getReader();if(!reader)throw unavailable();const chunks:Uint8Array[]=[];let size=0;
    for(;;){const part=await reader.read();if(signal.aborted)throw unavailable();if(part.done)break;if(!(part.value instanceof Uint8Array))throw unavailable();size+=part.value.byteLength;if(size>maxBytes||!compressed&&length!==null&&size>Number(length))throw unavailable();chunks.push(part.value.slice());}
    if(!compressed&&length!==null&&size!==Number(length))throw unavailable();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return clientPermissionsJson(bytes);
   }finally{signal.removeEventListener('abort',dispose);dispose();}
  };
  const authenticate=async()=>{
   const row=record(await json('/wp-admin/admin-post.php?action=weact_cms_client_management_session&mode=accounts',CLIENT_ACCOUNT_MUTATION_MAX_BYTES),['actor','restNonce','expiresAt']),actor=record(row.actor,['id','label']);
   if(!clientPermissionId(actor.id)||typeof row.restNonce!=='string'||!/^[A-Za-z0-9]{10}$/.test(row.restNonce)||typeof row.expiresAt!=='number'||!Number.isSafeInteger(row.expiresAt)||row.expiresAt<=Date.now()||row.expiresAt>Date.now()+365*86400000)throw unavailable();
   return {session:Object.freeze({actorId:actor.id,cookie,restNonce:row.restNonce,expiresAt:row.expiresAt}),label:clientPermissionLabel(actor.label)};
  };
  const snapshot=async(session:ValidatedSourceSession,label:string):Promise<ClientAccountPage>=>{
   const page=clientAccountsValue(await json('/wp-json/weact/v1/next-cms/client-management?mode=accounts',CLIENT_PERMISSIONS_MAX_BYTES,session),session.actorId);
   if(page.actor.label!==label)throw unavailable();if(page.delegation[input.operation]!==true)throw new CmsSourceError('FORBIDDEN',403);return page;
  };
  const operation=(async()=>{
   if(signal.aborted)throw unavailable();const initial=await authenticate(),before=await snapshot(initial.session,initial.label);
   if(input.operation==='delete'){
    const target=before.clients.find(c=>c.id===input.targetId);
    // A disabled target must reach native receipt arbitration for same-UUID replay.
    if(input.targetId===initial.session.actorId||target&&target.protectedReasons.length>0)throw new CmsSourceError('FORBIDDEN',403);
   }
   const result=clientAccountMutationValue(await json('/wp-json/weact/v1/next-cms/client-management/accounts',CLIENT_ACCOUNT_MUTATION_MAX_BYTES,initial.session,true),initial.session.actorId,input);
   if(before.version!==input.version&&(!result.replayed||before.version!==result.version))throw conflict();
   const previous=before.clients.find(c=>c.id===result.targetId);
   if(!result.replayed&&(input.operation==='create'?!!previous:!previous||previous.disabled))throw unavailable();
   const after=await snapshot(initial.session,initial.label);if(after.version!==result.version)throw conflict();const current=after.clients.find(c=>c.id===result.targetId);
   if(input.operation==='create'){if(!current||current.disabled||current.label!==input.displayName)throw conflict();}
   else if(!current||!current.disabled||previous&&(current.label!==previous.label||JSON.stringify(current.delegation)!==JSON.stringify(previous.delegation)))throw conflict();
   // Protection labels can legitimately change when the active manager count changes.
   // Their exact derived values are already validated by clientAccountsValue.
   if(members(before,result.targetId)!==members(after,result.targetId))throw conflict();
   const final=await authenticate();if(final.session.actorId!==initial.session.actorId||final.label!==initial.label)throw unavailable();if(initial.session.expiresAt<=Date.now()||final.session.expiresAt<=Date.now())throw new CmsSourceError('AUTH_REQUIRED',401);if(signal.aborted)throw unavailable();return result;
  })();
  try{return await Promise.race([operation,aborted]);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}
  finally{clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort();}
 }
}
