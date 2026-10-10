import 'server-only';
import {AnimalSource} from './animal-source';
import {animalId,animalVersion,animalText} from './animal-value';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {CmsSourceError,type ValidatedSourceSession} from './wordpress-source';
import {ANIMAL_THUMBNAIL_MAX_OWNERS,ANIMAL_THUMBNAIL_MAX_RESPONSE_BYTES,type DomainAnimalThumbnailOwner,type DomainAnimalThumbnail,type DomainAnimalThumbnails} from '@/contracts/domain-animal-thumbnails';

type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
const invalid=()=>new CmsSourceError('INVALID_REQUEST',400);
function record(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||![Object.prototype,null].includes(Object.getPrototypeOf(value)))throw unavailable();
 const own=Reflect.ownKeys(value);if(own.length!==keys.length||own.some(key=>typeof key!=='string'||!keys.includes(key)))throw unavailable();
 return value as Record<string,unknown>;
}
/** Reject duplicate decoded property names and non-integer JSON number lexemes. */
function strictJson(raw:string):unknown{
 const value:unknown=JSON.parse(raw),objects:Set<string>[]=[];
 for(let i=0;i<raw.length;i++){
  if(raw[i]==='{'){objects.push(new Set());continue;}if(raw[i]==='}'){objects.pop();continue;}
  if(raw[i]==='"'){
   const start=i++;for(;i<raw.length;i++){if(raw[i]==='\\'){i++;continue;}if(raw[i]==='"')break;}
   let next=i+1;while(next<raw.length&&/[\t\r\n ]/.test(raw[next]!))next++;
   if(raw[next]===':'){const key=JSON.parse(raw.slice(start,i+1)) as string,current=objects.at(-1);if(!current||current.has(key))throw unavailable();current.add(key);}
  }else if(/[-0-9]/.test(raw[i]!)){
   const start=i;while(i+1<raw.length&&!/[\t\r\n ,}\]]/.test(raw[i+1]!))i++;
   if(!/^(?:0|[1-9][0-9]*)$/.test(raw.slice(start,i+1)))throw unavailable();
  }
 }
 return value;
}
export function animalThumbnailOwners(value:unknown):DomainAnimalThumbnailOwner[]{
 try{
  if(!Array.isArray(value)||Object.getPrototypeOf(value)!==Array.prototype||value.length<1||value.length>ANIMAL_THUMBNAIL_MAX_OWNERS||Reflect.ownKeys(value).length!==value.length+1)throw invalid();
  const seen=new Set<string>();
  return value.map(raw=>{const row=record(raw,['id','version']);if(!animalId(row.id)||!animalVersion(row.version)||seen.has(row.id))throw invalid();seen.add(row.id);return {id:row.id,version:row.version};});
 }catch{throw invalid();}
}
export function animalThumbnailOwnersJson(raw:unknown):DomainAnimalThumbnailOwner[]{
 try{if(typeof raw!=='string'||!raw.isWellFormed()||Buffer.byteLength(raw,'utf8')>8192)throw invalid();return animalThumbnailOwners(strictJson(raw));}catch{throw invalid();}
}
function dto(raw:unknown,owners:DomainAnimalThumbnailOwner[]):DomainAnimalThumbnails{
 const root=record(raw,['items']);if(!Array.isArray(root.items)||root.items.length!==owners.length)throw unavailable();
 return {items:root.items.map((value,index)=>{
  const item=record(value,['id','version','thumbnail']),owner=owners[index]!;
  if(item.id!==owner.id||item.version!==owner.version||!animalId(item.id)||!animalVersion(item.version))throw unavailable();
  let thumbnail:DomainAnimalThumbnail|null=null;
  if(item.thumbnail!==null){
   const photo=record(item.thumbnail,['assetId','assetVersion','alt','manifest']),manifest=record(photo.manifest,['sha','width','height','byteSize']);
   if(!animalId(photo.assetId)||!animalVersion(photo.assetVersion)||(photo.alt!==null&&!animalText(photo.alt,500,2000,true))||typeof manifest.sha!=='string'||!/^[a-f0-9]{64}$/.test(manifest.sha)||!Number.isSafeInteger(manifest.width)||(manifest.width as number)<1||(manifest.width as number)>320||manifest.height!==manifest.width||!Number.isSafeInteger(manifest.byteSize)||(manifest.byteSize as number)<12||(manifest.byteSize as number)>20971520)throw unavailable();
   thumbnail={assetId:photo.assetId,assetVersion:photo.assetVersion,alt:photo.alt as string|null,manifest:{sha:manifest.sha,width:manifest.width as number,height:manifest.height as number,byteSize:manifest.byteSize as number}};
  }
  return {id:owner.id,version:owner.version,thumbnail};
 })};
}
function sessionValue(session:ValidatedSourceSession|null):asserts session is ValidatedSourceSession{
 if(!session||!Number.isSafeInteger(session.actorId)||session.actorId<1||!Number.isSafeInteger(session.expiresAt)||session.expiresAt<=Date.now()||typeof session.cookie!=='string'||selectSourceCookie(session.cookie)!==session.cookie||typeof session.restNonce!=='string'||!/^[a-zA-Z0-9]{10}$/.test(session.restNonce))throw new CmsSourceError('AUTH_REQUIRED',401);
}
function cancel(body:ReadableStream<Uint8Array>|null|undefined){if(body)try{void body.cancel().catch(()=>{});}catch{/* Untrusted cleanup never delays a result. */}}

export class AnimalThumbnailSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 private async bounded<T>(operation:(signal:AbortSignal)=>Promise<T>):Promise<T>{
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
  try{return await Promise.race([operation(controller.signal),deadline]);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}finally{clearTimeout(timer);controller.abort();}
 }
 private async json(input:string,init:RequestInit,signal:AbortSignal):Promise<unknown>{
  let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
  const cleanup=()=>{
   if(reader){try{void reader.cancel().catch(()=>{});}catch{/* No cleanup wait. */}try{reader.releaseLock();}catch{/* Retry after a pending read settles. */}}
   else cancel(response?.body);
  };
  signal.addEventListener('abort',cleanup,{once:true});
  try{
   if(signal.aborted)throw unavailable();
   const combined=init.signal?AbortSignal.any([signal,init.signal]):signal;
   response=await this.fetcher(input,{...init,signal:combined});if(signal.aborted)throw unavailable();
   const errors={401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT'} as const;
   if(Object.hasOwn(errors,response.status))throw new CmsSourceError(errors[response.status as keyof typeof errors],response.status);
   if(response.status!==200||response.redirected||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')??''))throw unavailable();
   const length=response.headers.get('content-length');
   if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>ANIMAL_THUMBNAIL_MAX_RESPONSE_BYTES))throw unavailable();
   reader=response.body?.getReader();if(!reader)throw unavailable();const chunks:Uint8Array[]=[];let size=0;
   for(;;){const part=await reader.read();if(signal.aborted)throw unavailable();if(part.done)break;if(!(part.value instanceof Uint8Array))throw unavailable();size+=part.value.byteLength;if(size>ANIMAL_THUMBNAIL_MAX_RESPONSE_BYTES||(length!==null&&size>Number(length)))throw unavailable();chunks.push(part.value);}
   if(length!==null&&size!==Number(length))throw unavailable();
   const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
   const value=strictJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(signal.aborted)throw unavailable();return value;
  }finally{
   signal.removeEventListener('abort',cleanup);cleanup();
  }
 }
 private auth(header:string|null,signal:AbortSignal){
  // Preserve the native animal-scope session policy while tightening this transport.
  const animals=new AnimalSource(this.origin,async(input,init)=>{
   if(input!==this.origin+'/wp-admin/admin-post.php?action=weact_animal_session')throw unavailable();
   return Response.json(await this.json(input,init,signal));
  });
  return animals.authenticate(header);
 }
 authenticate(header:string|null){return this.bounded(signal=>this.auth(header,signal));}
 /** Bootstrap, batch read and final authority fence share one HTTP operation deadline. */
 read(header:string|null,value:DomainAnimalThumbnailOwner[]):Promise<DomainAnimalThumbnails>{
  const owners=animalThumbnailOwners(value);
  return this.bounded(async signal=>{
   const {session}=await this.auth(header,signal);
   return this.metadata(session,owners,signal);
  });
 }
 private async metadata(session:ValidatedSourceSession,owners:DomainAnimalThumbnailOwner[],signal:AbortSignal):Promise<DomainAnimalThumbnails>{
  sessionValue(session);
  const query=new URLSearchParams({owners:JSON.stringify(owners)});
  const result=dto(await this.json(this.origin+'/wp-json/weact/v1/next-cms/animal-thumbnails?'+query,{method:'GET',headers:{Accept:'application/json',Cookie:session.cookie,'X-WP-Nonce':session.restNonce},cache:'no-store',redirect:'error'},signal),owners);
  const after=await this.auth(session.cookie,signal);
  if(after.session.actorId!==session.actorId)throw new CmsSourceError('FORBIDDEN',403);
  sessionValue(session);sessionValue(after.session);if(signal.aborted)throw unavailable();return result;
 }
 async list(session:ValidatedSourceSession|null,value:DomainAnimalThumbnailOwner[]):Promise<DomainAnimalThumbnails>{
  sessionValue(session);const owners=animalThumbnailOwners(value);
  return this.bounded(async signal=>{
   const before=await this.auth(session.cookie,signal);
   if(before.session.actorId!==session.actorId)throw new CmsSourceError('FORBIDDEN',403);
   const result=await this.metadata(before.session,owners,signal);
   sessionValue(session);return result;
  });
 }
}
