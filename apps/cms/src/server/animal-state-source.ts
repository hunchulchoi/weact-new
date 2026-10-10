import 'server-only';
import {animalStateMutationInput,canChangeAnimalState,type AnimalStateMutationInput} from '@/contracts/domain-animal-state';
import type {DomainAnimalDetail} from '@/contracts/domain-animals';
import {animalStateResult,animalStateUnchanged} from '@/lib/animal-state-result';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {CmsSourceError,type ValidatedSourceSession} from './wordpress-source';
import {AnimalSource} from './animal-source';
import {animalId,animalDetailValue} from './animal-value';
import {readAnimalStateJson,cancelAnimalStateBody} from './animal-state-json';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
export class AnimalStateSource{
 private readonly origin:string;
 private readonly reader:AnimalSource;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;this.reader=new AnimalSource(this.origin,fetcher);}
 authenticate(header:string|null){return this.reader.authenticate(header);}
 private requireSession(session:ValidatedSourceSession|null):asserts session is ValidatedSourceSession{
  if(!session||!Number.isSafeInteger(session.actorId)||session.actorId<1||!Number.isSafeInteger(session.expiresAt)||session.expiresAt<=Date.now()||typeof session.cookie!=='string'||selectSourceCookie(session.cookie)!==session.cookie||typeof session.restNonce!=='string'||!/^[A-Za-z0-9]{10}$/.test(session.restNonce))throw new CmsSourceError('AUTH_REQUIRED',401);
 }
 private requireWrite():void{if(!loadConfig({...process.env,WEACT_API_BASE_URL:this.origin}).writesEnabled)throw new CmsSourceError('WRITE_DISABLED',503);}
 private async request(session:ValidatedSourceSession,id:string,signal:AbortSignal,input?:AnimalStateMutationInput):Promise<unknown>{
  if(signal.aborted)throw unavailable();let response:Response|undefined;
  try{
   response=await this.fetcher(this.origin+'/wp-json/weact/v1/next-cms/animals/'+id+(input?'/state':''),{method:input?'POST':'GET',...(input?{body:JSON.stringify(input)}:{}),headers:{Accept:'application/json',Cookie:session.cookie,'X-WP-Nonce':session.restNonce,...(input?{'Content-Type':'application/json'}:{})},cache:'no-store',redirect:'error',signal});
   if(signal.aborted)throw unavailable();
   const errors={400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',422:'UNSUPPORTED_CONTENT'} as const;
   if(response.status in errors)throw new CmsSourceError(errors[response.status as keyof typeof errors],response.status);
   if(response.status!==200||response.redirected)throw unavailable();
   return await readAnimalStateJson(response,signal,4*1024*1024);
  }finally{cancelAnimalStateBody(response?.body);}
 }
 async saveState(session:ValidatedSourceSession|null,id:string,value:AnimalStateMutationInput,external?:AbortSignal):Promise<DomainAnimalDetail>{
  this.requireSession(session);let input:AnimalStateMutationInput;
  try{if(!animalId(id))throw new Error();input=animalStateMutationInput(value);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
  this.requireWrite();if(input.axis!=='adoption'&&input.axis!=='application')throw new CmsSourceError('FORBIDDEN',403);
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined;
  let rejectAbort!:(error:CmsSourceError)=>void;
  const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
  const abort=()=>{controller.abort();rejectAbort(unavailable());};
  external?.addEventListener('abort',abort,{once:true});timer=setTimeout(abort,20000);
  const current=()=>{if(controller.signal.aborted||external?.aborted)throw unavailable();this.requireSession(session);this.requireWrite();};
  const operation=(async()=>{
   current();let owner:DomainAnimalDetail;
   try{owner=animalDetailValue(await this.request(session,id,controller.signal),id);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}
   current();if(!canChangeAnimalState(owner.canChangeState,input.axis))throw new CmsSourceError('FORBIDDEN',403);
   // Version+1 is a legitimate receipt replay candidate, decided by native under its lock.
   if(owner.version!==input.version&&owner.version!==input.version+1)throw new CmsSourceError('CONFLICT',409);
   let committed:DomainAnimalDetail;
   try{committed=animalStateResult(animalDetailValue(await this.request(session,id,controller.signal,input),id),owner,input);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}
   current();if(!canChangeAnimalState(committed.canChangeState,input.axis))throw new CmsSourceError('FORBIDDEN',403);
   const latest=await this.reader.authenticate(session.cookie);current();
   if(latest.session.actorId!==session.actorId||latest.session.cookie!==session.cookie)throw new CmsSourceError('FORBIDDEN',403);
   const fresh=animalDetailValue(await this.request(latest.session,id,controller.signal),id);current();
   if(!canChangeAnimalState(fresh.canChangeState,input.axis))throw new CmsSourceError('FORBIDDEN',403);
   if(!animalStateUnchanged(committed,fresh))throw new CmsSourceError('CONFLICT',409);
   return fresh;
  })();
  try{if(external?.aborted)abort();return await Promise.race([operation,aborted]);}
  catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}
  finally{clearTimeout(timer);external?.removeEventListener('abort',abort);controller.abort();}
 }
}
