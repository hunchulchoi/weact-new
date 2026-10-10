import 'server-only';
import type {SchedulePage,ScheduleRecord,ScheduleSaveInput} from '@/contracts/schedules';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {CmsSourceError,type ValidatedSourceSession} from './wordpress-source';
import {scheduleInputValue,scheduleJson,scheduleObject,SCHEDULE_FIELD_KEYS} from './schedule-input';
import {schedulePageValue,scheduleRecordValue} from './schedule-value';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
// Native ledger is 1MiB; WP JSON may escape each stored UTF8 byte sixfold.
const MAX_RESPONSE_BYTES=6*1024*1024+64*1024;
export class ScheduleSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 private requireSession(session:ValidatedSourceSession|null):asserts session is ValidatedSourceSession{if(!session||!Number.isSafeInteger(session.actorId)||session.actorId<1||!Number.isSafeInteger(session.expiresAt)||session.expiresAt<=Date.now()||typeof session.cookie!=='string'||selectSourceCookie(session.cookie)!==session.cookie||typeof session.restNonce!=='string'||!/^[A-Za-z0-9]{10}$/.test(session.restNonce))throw new CmsSourceError('AUTH_REQUIRED',401);}
 private writes():boolean{return loadConfig({...process.env,WEACT_API_BASE_URL:this.origin}).writesEnabled;}
 private requireWrite():void{if(!this.writes())throw new CmsSourceError('WRITE_DISABLED',503);}
 private async request(path:string,cookie:string,nonce?:string,input?:ScheduleSaveInput):Promise<unknown>{
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
  const operation=(async()=>{
   const headers:Record<string,string>={Accept:'application/json',Cookie:cookie};if(nonce)headers['X-WP-Nonce']=nonce;if(input)headers['Content-Type']='application/json';
   const response=await this.fetcher(this.origin+path,{method:input?'POST':'GET',headers,...(input?{body:JSON.stringify(input)}:{}),cache:'no-store',redirect:'error',signal:controller.signal});
   if(controller.signal.aborted)throw unavailable();const errors={400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT'} as const;
   if(response.status in errors)throw new CmsSourceError(errors[response.status as keyof typeof errors],response.status);
   if(response.status!==200||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')??''))throw unavailable();
   const length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_RESPONSE_BYTES))throw unavailable();
   reader=response.body?.getReader();if(!reader)throw unavailable();let size=0;const chunks:Uint8Array[]=[];
   for(;;){const part=await reader.read();if(controller.signal.aborted)throw unavailable();if(part.done)break;size+=part.value.byteLength;if(size>MAX_RESPONSE_BYTES)throw unavailable();chunks.push(part.value);}
   if(length!==null&&size!==Number(length))throw unavailable();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return scheduleJson(bytes);
  })();
  try{return await Promise.race([operation,deadline]);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}
  finally{clearTimeout(timer);controller.abort();if(reader){void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{/* Cancellation must not hold the bounded response. */}}}
 }
 async authenticate(header:string|null):Promise<{session:ValidatedSourceSession;actorLabel:string}>{
  const cookie=selectSourceCookie(header);if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const raw=await this.request('/wp-admin/admin-post.php?action=weact_schedule_session',cookie);
  try{const row=scheduleObject(raw,['actor','restNonce','expiresAt']),actor=scheduleObject(row.actor,['id','label']);
   if(!Number.isSafeInteger(actor.id)||(actor.id as number)<1||typeof actor.label!=='string'||!actor.label.isWellFormed()||Array.from(actor.label).length>200||new TextEncoder().encode(actor.label).length>800||/[\u0000-\u001f\u007f]/.test(actor.label)||typeof row.restNonce!=='string'||!/^[A-Za-z0-9]{10}$/.test(row.restNonce)||!Number.isSafeInteger(row.expiresAt)||(row.expiresAt as number)<=Date.now()||(row.expiresAt as number)>Date.now()+365*86400000)throw unavailable();
   return {session:Object.freeze({actorId:actor.id as number,cookie,restNonce:row.restNonce,expiresAt:row.expiresAt as number}),actorLabel:actor.label};
  }catch{throw unavailable();}
 }
 async list(session:ValidatedSourceSession|null):Promise<SchedulePage>{this.requireSession(session);const raw=await this.request('/wp-json/weact/v1/next-cms/schedules',session.cookie,session.restNonce);try{return schedulePageValue(raw,this.writes());}catch{throw unavailable();}}
 async save(session:ValidatedSourceSession|null,value:ScheduleSaveInput):Promise<ScheduleRecord>{
  this.requireSession(session);let input:ScheduleSaveInput;try{input=scheduleInputValue(value);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}this.requireWrite();
  const raw=await this.request('/wp-json/weact/v1/next-cms/schedules/save',session.cookie,session.restNonce,input);let committed:ScheduleRecord;
  try{committed=scheduleRecordValue(raw);if(committed.id!==(input.id??input.mutationId)||committed.version!==(input.version===null?1:input.version+1)||SCHEDULE_FIELD_KEYS.some(key=>committed[key as keyof ScheduleRecord]!==input[key as keyof ScheduleSaveInput]))throw unavailable();}catch{throw unavailable();}
  this.requireWrite();const page=await this.list(session);this.requireWrite();if(!(input.id===null?page.operations.create:page.operations.edit)||(input.id!==null&&input.publication==='stopped'&&!page.operations.stop))throw new CmsSourceError('FORBIDDEN',403);
  const current=page.items.find(item=>item.id===committed.id);if(!current||Object.keys(committed).some(key=>committed[key as keyof ScheduleRecord]!==current[key as keyof ScheduleRecord]))throw new CmsSourceError('CONFLICT',409);return current;
 }
}
