import 'server-only';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {CmsSourceError,type ValidatedSourceSession} from './wordpress-source';
import {clientPermissionChangeInput,CLIENT_PERMISSION_CHANGE_MAX_BYTES} from './client-permission-change-input';
import {clientPermissionId,clientPermissionLabel,clientPermissionsJson,clientPermissionsValue,CLIENT_PERMISSIONS_MAX_BYTES} from './client-permissions-value';
import {CLIENT_PERMISSION_RESOURCES,clientPermissionIsPage} from '@/contracts/client-permissions';
import type {ClientPermissionsPage} from '@/contracts/client-permissions';
import type {ClientPermissionChangeInput} from '@/contracts/client-permission-change';
import {CLIENT_PERMISSION_MUTATION_MAX_BYTES,type ClientPermissionMutationResult,type ClientPermissionMutationChange} from '@/contracts/client-permission-mutation';
type Fetcher=(url:string,init:RequestInit)=>Promise<Response>;
const OPS=['view','create','edit','delete'] as const;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
const conflict=()=>new CmsSourceError('CONFLICT',409);
function record(value:unknown,keys:readonly string[]):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)throw unavailable();const row=value as Record<string,unknown>;if(Object.keys(row).length!==keys.length||Object.keys(row).some(key=>!keys.includes(key)))throw unavailable();return row;}
function cancel(target:{cancel():Promise<unknown>}|null|undefined){try{if(target)void target.cancel().catch(()=>{});}catch{/* Cleanup never replaces or delays the result. */}}
/** Strict current native receipt. Request/actor matching is not native write authority. */
export function clientPermissionMutationValue(value:unknown,actorId:number,input:ClientPermissionChangeInput):ClientPermissionMutationResult{
 const row=record(value,['actorId','targetId','version','mutationId','changes','replayed']);
 if(!clientPermissionId(actorId)||row.actorId!==actorId||!clientPermissionId(row.targetId)||row.targetId!==input.targetId||row.targetId===actorId||typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version)||row.version===input.version||row.mutationId!==input.mutationId||typeof row.replayed!=='boolean'||!Array.isArray(row.changes)||row.changes.length===0||row.changes.length>CLIENT_PERMISSION_RESOURCES.reduce((sum,id)=>sum+(clientPermissionIsPage(id)?2:4),2))throw unavailable();
 let previous=-1;const changes=row.changes.map(raw=>{
  const c=record(raw,['resource','operation','before','after']);
  const resource=c.resource as ClientPermissionMutationChange['resource'],operation=c.operation as ClientPermissionMutationChange['operation'];
  const index=resource==='accounts'?CLIENT_PERMISSION_RESOURCES.length:CLIENT_PERMISSION_RESOURCES.indexOf(resource);
  const op=OPS.indexOf(operation),order=index*4+op;
  if(index<0||op<0||order<=previous||resource==='accounts'&&(operation!=='create'&&operation!=='delete')||resource!=='accounts'&&clientPermissionIsPage(resource)&&(operation==='create'||operation==='delete')||!['allow','deny','unset'].includes(c.before as string)||!['allow','deny'].includes(c.after as string)||(c.before==='allow')===(c.after==='allow'))throw unavailable();
  const expected=resource==='accounts'?input.accounts[operation as 'create'|'delete']:input.resources[resource]?.[operation];
  if(typeof expected!=='boolean'||expected!==(c.after==='allow'))throw unavailable();previous=order;
  return {resource,operation,before:c.before,after:c.after} as ClientPermissionMutationChange;
 });
 return {actorId,targetId:row.targetId,version:row.version,mutationId:input.mutationId,changes,replayed:row.replayed};
}
/** Server-only fixed-origin fixture-gated transport. Unregistered; never retries POST. */
export class ClientPermissionMutationHttp{
 private readonly origin:string;private readonly writesEnabled:boolean;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){const config=loadConfig({...process.env,WEACT_API_BASE_URL:origin});this.origin=config.sourceOrigin;this.writesEnabled=config.writesEnabled;}
 async change(header:string|null,value:ClientPermissionChangeInput,external?:AbortSignal):Promise<ClientPermissionMutationResult>{
  const cookie=selectSourceCookie(header);if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  let input:ClientPermissionChangeInput;try{input=clientPermissionChangeInput(value);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
  const body=JSON.stringify(input);if(Buffer.byteLength(body)>CLIENT_PERMISSION_CHANGE_MAX_BYTES)throw new CmsSourceError('INVALID_REQUEST',400);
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
   const row=record(await json('/wp-admin/admin-post.php?action=weact_cms_client_management_session&mode=permissions',CLIENT_PERMISSION_MUTATION_MAX_BYTES),['actor','restNonce','expiresAt']),actor=record(row.actor,['id','label']);
   if(!clientPermissionId(actor.id)||typeof row.restNonce!=='string'||!/^[A-Za-z0-9]{10}$/.test(row.restNonce)||typeof row.expiresAt!=='number'||!Number.isSafeInteger(row.expiresAt)||row.expiresAt<=Date.now()||row.expiresAt>Date.now()+365*86400000)throw unavailable();
   return {session:Object.freeze({actorId:actor.id,cookie,restNonce:row.restNonce,expiresAt:row.expiresAt}),label:clientPermissionLabel(actor.label)};
  };
  const snapshot=async(session:ValidatedSourceSession,label:string):Promise<ClientPermissionsPage>=>{
   const page=clientPermissionsValue(await json('/wp-json/weact/v1/next-cms/client-management?mode=permissions',CLIENT_PERMISSIONS_MAX_BYTES,session),session.actorId);
   if(page.actor.label!==label)throw unavailable();const target=page.clients.find(c=>c.id===input.targetId);if(!target||target.disabled||input.targetId===session.actorId)throw new CmsSourceError('FORBIDDEN',403);return page;
  };
  const operation=(async()=>{
   if(signal.aborted)throw unavailable();const initial=await authenticate(),before=await snapshot(initial.session,initial.label);
   const result=clientPermissionMutationValue(await json('/wp-json/weact/v1/next-cms/client-management/permissions',CLIENT_PERMISSION_MUTATION_MAX_BYTES,initial.session,true),initial.session.actorId,input);
   if(before.version!==input.version&&(!result.replayed||before.version!==result.version))throw conflict();
   if(before.version===input.version){
    const target=before.clients.find(c=>c.id===input.targetId)!,expected:{resource:string;operation:string;before:string}[]=[];
    for(const row of target.resources)for(const op of OPS){if(clientPermissionIsPage(row.id)&&(op==='create'||op==='delete'))continue;if((row.operations[op]==='allow')!==input.resources[row.id][op])expected.push({resource:row.id,operation:op,before:row.operations[op]});}
    for(const op of ['create','delete'] as const)if(target.accounts[op]!==input.accounts[op])expected.push({resource:'accounts',operation:op,before:target.accounts[op]?'allow':'deny'});
    if(expected.length!==result.changes.length||expected.some((c,i)=>{const actual=result.changes[i]!;return c.resource!==actual.resource||c.operation!==actual.operation||c.resource!=='accounts'&&c.before!==actual.before;}))throw unavailable();
   }
   const after=await snapshot(initial.session,initial.label);if(after.version!==result.version)throw conflict();const target=after.clients.find(c=>c.id===input.targetId)!;
   for(const c of result.changes){const actual=c.resource==='accounts'?(target.accounts[c.operation as 'create'|'delete']?'allow':'deny'):target.resources.find(r=>r.id===c.resource)?.operations[c.operation];if(actual!==c.after)throw conflict();}
   for(const row of target.resources)for(const op of OPS){if(clientPermissionIsPage(row.id)&&(op==='create'||op==='delete'))continue;if((row.operations[op]==='allow')!==input.resources[row.id][op])throw unavailable();}
   if(target.accounts.create!==input.accounts.create||target.accounts.delete!==input.accounts.delete)throw unavailable();
   const final=await authenticate();if(final.session.actorId!==initial.session.actorId||final.label!==initial.label)throw unavailable();if(initial.session.expiresAt<=Date.now()||final.session.expiresAt<=Date.now())throw new CmsSourceError('AUTH_REQUIRED',401);if(signal.aborted)throw unavailable();return result;
  })();
  try{return await Promise.race([operation,aborted]);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}
  finally{clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort();}
 }
}
