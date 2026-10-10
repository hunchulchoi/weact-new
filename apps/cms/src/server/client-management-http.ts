import 'server-only';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {CmsSourceError,type ValidatedSourceSession} from './wordpress-source';
import {clientPermissionId,clientPermissionLabel,clientPermissionsJson,CLIENT_PERMISSIONS_MAX_BYTES} from './client-permissions-value';
export type ClientManagementReceipt={actor:{id:number;label:string}};
export type ClientManagementMode='permissions'|'accounts';
type Fetcher=(url:string,init:RequestInit)=>Promise<Response>;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
function cancel(target:{cancel():Promise<unknown>}|null|undefined){try{if(target)void target.cancel().catch(()=>{});}catch{/* Cleanup cannot hold or replace a result. */}}
function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value!==null&&typeof value==='object')return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical((value as Record<string,unknown>)[key])).join(',')+'}';
 return JSON.stringify(value);
}
function record(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)throw unavailable();const row=value as Record<string,unknown>;
 if(Object.keys(row).length!==keys.length||Object.keys(row).some(key=>!keys.includes(key)))throw unavailable();return row;
}
/** Permissions-mode native developer gate is authority. No role/cap inference. */
export class ClientManagementHttp{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 async read<T extends ClientManagementReceipt>(mode:ClientManagementMode,header:string|null,decode:(wire:unknown,actorId:number)=>T,external?:AbortSignal):Promise<T>{
  if(!['permissions','accounts'].includes(mode))throw new CmsSourceError('INVALID_REQUEST',400);
  const cookie=selectSourceCookie(header);if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const controller=new AbortController(),signal=external?AbortSignal.any([controller.signal,external]):controller.signal;
  let timer:ReturnType<typeof setTimeout>|undefined,rejectAbort!:(error:unknown)=>void;
  const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
  const abort=()=>rejectAbort(unavailable());signal.addEventListener('abort',abort,{once:true});
  timer=setTimeout(()=>controller.abort(),5000);
  const json=async(path:string,session?:ValidatedSourceSession):Promise<unknown>=>{
   let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,disposed=false;
   const dispose=()=>{
    if(disposed||(!reader&&!response?.body))return;disposed=true;
    if(reader){cancel(reader);try{reader.releaseLock();}catch{/* Cleanup cannot replace the response. */}}else cancel(response?.body);
   };
   signal.addEventListener('abort',dispose,{once:true});
   try{
    if(signal.aborted)throw unavailable();
    const headers:Record<string,string>={Accept:'application/json',Cookie:cookie};if(session)headers['X-WP-Nonce']=session.restNonce;
    response=await this.fetcher(this.origin+path,{method:'GET',headers,cache:'no-store',redirect:'error',signal});
    if(signal.aborted)throw unavailable();
    const errors={400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT'} as const;
    if(Object.hasOwn(errors,response.status))throw new CmsSourceError(errors[response.status as keyof typeof errors],response.status);
    if(response.status!==200||response.redirected||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('Content-Type')??''))throw unavailable();
    const length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>CLIENT_PERMISSIONS_MAX_BYTES))throw unavailable();
    reader=response.body?.getReader();if(!reader)throw unavailable();const chunks:Uint8Array[]=[];let size=0;
    for(;;){const part=await reader.read();if(signal.aborted)throw unavailable();if(part.done)break;if(!(part.value instanceof Uint8Array))throw unavailable();size+=part.value.byteLength;if(size>CLIENT_PERMISSIONS_MAX_BYTES||(length!==null&&size>Number(length)))throw unavailable();chunks.push(part.value);}
    if(length!==null&&size!==Number(length))throw unavailable();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    return clientPermissionsJson(bytes);
   }finally{signal.removeEventListener('abort',dispose);dispose();}
  };
  const authenticate=async()=>{
   const row=record(await json('/wp-admin/admin-post.php?action=weact_cms_client_management_session&mode='+mode),['actor','restNonce','expiresAt']),actor=record(row.actor,['id','label']);
   if(!clientPermissionId(actor.id)||typeof row.restNonce!=='string'||!/^[A-Za-z0-9]{10}$/.test(row.restNonce)||typeof row.expiresAt!=='number'||!Number.isSafeInteger(row.expiresAt)||row.expiresAt<=Date.now()||row.expiresAt>Date.now()+365*86400000)throw unavailable();
   return {session:Object.freeze({actorId:actor.id,cookie,restNonce:row.restNonce,expiresAt:row.expiresAt}),label:clientPermissionLabel(actor.label)};
  };
  const operation=(async()=>{
   if(signal.aborted)throw unavailable();const initial=await authenticate();
   const path='/wp-json/weact/v1/next-cms/client-management?mode='+mode;
   const beforeWire=await json(path,initial.session),before=decode(beforeWire,initial.session.actorId);
   if(before.actor.id!==initial.session.actorId||before.actor.label!==initial.label)throw unavailable();
   const afterWire=await json(path,initial.session),after=decode(afterWire,initial.session.actorId);
   if(canonical(beforeWire)!==canonical(afterWire))throw new CmsSourceError('CONFLICT',409);
   if(after.actor.id!==initial.session.actorId||after.actor.label!==initial.label)throw unavailable();
   const final=await authenticate();
   if(final.session.actorId!==initial.session.actorId||final.label!==initial.label)throw unavailable();
   if(signal.aborted)throw unavailable();if(initial.session.expiresAt<=Date.now()||final.session.expiresAt<=Date.now())throw new CmsSourceError('AUTH_REQUIRED',401);
   return after;
  })();
  try{return await Promise.race([operation,aborted]);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}
  finally{clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort();}
 }
}
