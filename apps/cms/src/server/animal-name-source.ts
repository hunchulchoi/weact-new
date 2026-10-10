import 'server-only';
import {animalStateUnchanged} from '@/lib/animal-state-result';
import {animalNameMutationInput,type AnimalNameMutationInput} from '@/contracts/domain-animal-mutation';
import {ANIMAL_NOTE_KEYS,type DomainAnimalDetail} from '@/contracts/domain-animals';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {CmsSourceError,type ValidatedSourceSession} from './wordpress-source';
import {AnimalSource} from './animal-source';
import {animalId,animalDetailValue} from './animal-value';
import {animalNameJson} from './animal-name-json';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
const MAX_BYTES=4*1024*1024;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
export class AnimalNameSource{
 private readonly origin:string;
 private readonly reader:AnimalSource;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;this.reader=new AnimalSource(this.origin,fetcher);}
 authenticate(header:string|null){return this.reader.authenticate(header);}
 private requireSession(session:ValidatedSourceSession|null):asserts session is ValidatedSourceSession{
  if(!session||!Number.isSafeInteger(session.actorId)||session.actorId<1||!Number.isSafeInteger(session.expiresAt)||session.expiresAt<=Date.now()
   ||typeof session.cookie!=='string'||selectSourceCookie(session.cookie)!==session.cookie||typeof session.restNonce!=='string'||!/^[A-Za-z0-9]{10}$/.test(session.restNonce))throw new CmsSourceError('AUTH_REQUIRED',401);
 }
 private requireWrite():void{if(!loadConfig({...process.env,WEACT_API_BASE_URL:this.origin}).writesEnabled)throw new CmsSourceError('WRITE_DISABLED',503);}
 private async post(session:ValidatedSourceSession,id:string,input:AnimalNameMutationInput):Promise<unknown>{
  const controller=new AbortController();let reader:ReadableStreamDefaultReader<Uint8Array>|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
  const operation=(async()=>{
   const response=await this.fetcher(this.origin+'/wp-json/weact/v1/next-cms/animals/'+id+'/name',{
    method:'POST',body:JSON.stringify(input),headers:{Accept:'application/json',Cookie:session.cookie,'X-WP-Nonce':session.restNonce,'Content-Type':'application/json'},
    cache:'no-store',redirect:'error',signal:controller.signal,
   });
   if(controller.signal.aborted)throw unavailable();
   const errors={400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT'} as const;
   if(response.status in errors)throw new CmsSourceError(errors[response.status as keyof typeof errors],response.status);
   if(response.status!==200||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')??''))throw unavailable();
   const encoding=response.headers.get('Content-Encoding')?.trim().toLowerCase();if(encoding&&!['identity','gzip','br','deflate'].includes(encoding))throw unavailable();
   const length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_BYTES))throw unavailable();
   reader=response.body?.getReader();if(!reader)throw unavailable();const chunks:Uint8Array[]=[];let size=0;
   for(;;){const part=await reader.read();if(controller.signal.aborted)throw unavailable();if(part.done)break;size+=part.value.byteLength;if(size>MAX_BYTES)throw unavailable();chunks.push(part.value.slice());}
   const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
   if((!encoding||encoding==='identity')&&length!==null&&size!==Number(length))throw unavailable();
   return animalNameJson(bytes);
  })();
  try{return await Promise.race([operation,deadline]);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}
  finally{clearTimeout(timer);controller.abort();if(reader){void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{/* Do not await an untrusted response cancellation. */}}}
 }
 async saveName(session:ValidatedSourceSession|null,id:string,value:AnimalNameMutationInput):Promise<DomainAnimalDetail>{
  this.requireSession(session);let input:AnimalNameMutationInput;
  try{if(!animalId(id))throw new Error();input=animalNameMutationInput(value);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
  this.requireWrite();const raw=await this.post(session,id,input);let committed:DomainAnimalDetail;
  try{committed=animalDetailValue(raw,id);if(committed.version!==input.version+1||committed.name!==input.name||committed.canEdit!==true)throw new Error();}catch{throw unavailable();}
  // A successful receipt does not authorize returning stale data after a role/token/owner change.
  this.requireWrite();const current=await this.reader.detail(session,id);this.requireWrite();
  if(!current.canEdit)throw new CmsSourceError('FORBIDDEN',403);
  if(!animalStateUnchanged(committed,current))throw new CmsSourceError('CONFLICT',409);
  return current;
 }
}
