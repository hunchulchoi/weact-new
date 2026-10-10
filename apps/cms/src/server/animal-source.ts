import 'server-only';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {CmsSourceError,type ValidatedSourceSession} from './wordpress-source';
import {animalRecord,animalText,animalId,animalFilters,animalPageValue,animalDetailValue,animalVersion,animalHistoryValue} from './animal-value';
import type {DomainAnimalFilters,DomainAnimalPage,DomainAnimalDetail} from '@/contracts/domain-animals';
import type {DomainAnimalHistory} from '@/contracts/domain-animal-history';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
// Ten TEXT notes may be escaped by JSON into six bytes for each original byte.
const MAX_BYTES=4*1024*1024;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
export class AnimalSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 private requireSession(session:ValidatedSourceSession|null):asserts session is ValidatedSourceSession{
  if(!session||!Number.isSafeInteger(session.actorId)||session.actorId<1||!Number.isSafeInteger(session.expiresAt)||session.expiresAt<=Date.now()||typeof session.cookie!=='string'||selectSourceCookie(session.cookie)!==session.cookie||typeof session.restNonce!=='string'||!/^[A-Za-z0-9]{10}$/.test(session.restNonce))throw new CmsSourceError('AUTH_REQUIRED',401);
 }
 private async request(path:string,cookie:string,nonce?:string):Promise<unknown>{
  const controller=new AbortController();let reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
  const operation=(async()=>{
   const headers:Record<string,string>={Accept:'application/json',Cookie:cookie};if(nonce)headers['X-WP-Nonce']=nonce;
   const response=await this.fetcher(this.origin+path,{method:'GET',headers,cache:'no-store',redirect:'error',signal:controller.signal});
   if(controller.signal.aborted)throw unavailable();
   const errors={401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT'} as const;
   if(response.status in errors)throw new CmsSourceError(errors[response.status as keyof typeof errors],response.status);
   if(!response.ok||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('content-type')??''))throw unavailable();
   const length=response.headers.get('content-length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_BYTES))throw unavailable();
   reader=response.body?.getReader();if(!reader)throw unavailable();
   const chunks:Uint8Array[]=[];let bytes=0;
   while(true){const part=await reader.read();if(controller.signal.aborted)throw unavailable();if(part.done)break;bytes+=part.value.byteLength;if(bytes>MAX_BYTES)throw unavailable();chunks.push(part.value);}
   const all=new Uint8Array(bytes);let at=0;for(const chunk of chunks){all.set(chunk,at);at+=chunk.byteLength;}
   const text=new TextDecoder('utf-8',{fatal:true}).decode(all),value:unknown=JSON.parse(text);
   // JSON.parse otherwise silently chooses the last duplicate identity or permission key.
   const stack:Set<string>[]=[];
   for(let i=0;i<text.length;i++){
    if(text[i]==='{'){stack.push(new Set());continue;}if(text[i]==='}'){stack.pop();continue;}
    if(text[i]!=='"')continue;const start=i++;for(;i<text.length;i++){if(text[i]==='\\'){i++;continue;}if(text[i]==='"')break;}
    let next=i+1;while(next<text.length && /\s/.test(text[next]!))next++;if(text[next]!==':')continue;
    const key=JSON.parse(text.slice(start,i+1)) as string,current=stack.at(-1);if(!current||current.has(key))throw unavailable();current.add(key);
   }
   return value;
  })();
  try{return await Promise.race([operation,deadline]);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}
  finally{clearTimeout(timer);controller.abort();if(reader){void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{/* Pending reads settle on cancellation; cleanup must not hold the response. */}}}
 }
 async authenticate(header:string|null):Promise<{session:ValidatedSourceSession;actorLabel:string}>{
  const cookie=selectSourceCookie(header);if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const response=await this.request('/wp-admin/admin-post.php?action=weact_animal_session',cookie);
  try{
   const v=animalRecord(response,['actor','restNonce','expiresAt']),actor=animalRecord(v.actor,['id','label']);
   if(!Number.isSafeInteger(actor.id)||(actor.id as number)<1||!animalText(actor.label,200,800,true)||typeof v.restNonce!=='string'||!/^[A-Za-z0-9]{10}$/.test(v.restNonce)||!Number.isSafeInteger(v.expiresAt)||(v.expiresAt as number)<=Date.now()||(v.expiresAt as number)>Date.now()+365*86400000)throw unavailable();
   return {session:Object.freeze({actorId:actor.id as number,cookie,restNonce:v.restNonce,expiresAt:v.expiresAt as number}),actorLabel:actor.label};
  }catch{throw unavailable();}
 }
 async list(session:ValidatedSourceSession|null,input:DomainAnimalFilters):Promise<DomainAnimalPage>{
  this.requireSession(session);let filters:DomainAnimalFilters;try{filters=animalFilters(input);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
  const q=new URLSearchParams({q:filters.q,offset:String(filters.offset)});
  const keys={protection:'protection_status',adoption:'adoption_status',application:'application_status',publication:'publication_status',publicTab:'public_tab'} as const;
  for(const k of Object.keys(keys) as (keyof typeof keys)[])if(filters[k])q.set(keys[k],filters[k]);
  const dto=await this.request('/wp-json/weact/v1/next-cms/animals?'+q,session.cookie,session.restNonce);
  try{return animalPageValue(dto,filters.offset);}catch{throw unavailable();}
 }
 async history(session:ValidatedSourceSession|null,id:string,version:number):Promise<DomainAnimalHistory>{
  this.requireSession(session);if(!animalId(id)||!animalVersion(version))throw new CmsSourceError('INVALID_REQUEST',400);
  const dto=await this.request('/wp-json/weact/v1/next-cms/animals/'+id+'/history?version='+version,session.cookie,session.restNonce);
  try{return animalHistoryValue(dto,id,version);}catch{throw unavailable();}
 }
 async detail(session:ValidatedSourceSession|null,id:string):Promise<DomainAnimalDetail>{
  this.requireSession(session);if(!animalId(id))throw new CmsSourceError('INVALID_REQUEST',400);
  const dto=await this.request('/wp-json/weact/v1/next-cms/animals/'+id,session.cookie,session.restNonce);
  try{const detail=animalDetailValue(dto,id),config=loadConfig({...process.env,WEACT_API_BASE_URL:this.origin});return {...detail,canEdit:detail.canEdit&&config.writesEnabled,...(detail.canChangeState?{canChangeState:{adoption:detail.canChangeState.adoption&&config.writesEnabled,application:detail.canChangeState.application&&config.writesEnabled}}:{})};}catch{throw unavailable();}
 }
}
