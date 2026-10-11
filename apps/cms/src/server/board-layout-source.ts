import 'server-only';
import {boardLayoutsValue,boardLayoutSaveInput,type BoardLayoutsPage,type BoardLayoutSaveInput} from '@/contracts/board-layouts';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {CmsSourceError} from './wordpress-source';
import {clientPermissionsJson,clientPermissionId,clientPermissionLabel} from './client-permissions-value';
type Fetcher=(url:string,init:RequestInit)=>Promise<Response>;
type Session={actorId:number;label:string;restNonce:string;expiresAt:number};
const MAX_BYTES=65536;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
const forbidden=()=>new CmsSourceError('FORBIDDEN',403);
const conflict=()=>new CmsSourceError('CONFLICT',409);
function cancel(target:{cancel():Promise<unknown>}|null|undefined):void{try{if(target)void target.cancel().catch(()=>{});}catch{/* Cleanup cannot delay or replace a result. */}}
function object(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)throw unavailable();
 if(Object.keys(value).length!==keys.length||Object.keys(value).some(key=>!keys.includes(key)))throw unavailable();return value as Record<string,unknown>;
}
function same(a:BoardLayoutsPage,b:BoardLayoutsPage):boolean{return JSON.stringify(a)===JSON.stringify(b);}
/** Fixed native CMS settings transport. No inferred role, persisted nonce, or automatic retry. */
export class BoardLayoutSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 private writes():boolean{return loadConfig({...process.env,WEACT_API_BASE_URL:this.origin}).writesEnabled;}
 private requireWrite():void{if(!this.writes())throw new CmsSourceError('WRITE_DISABLED',503);}
 private attenuate(page:BoardLayoutsPage):BoardLayoutsPage{const allowed=this.writes();return {...page,writesEnabled:allowed&&page.writesEnabled,tabs:page.tabs.map(tab=>({...tab,canEdit:allowed&&page.writesEnabled&&tab.canEdit}))};}
 async read(cookieHeader:string|null,external?:AbortSignal):Promise<BoardLayoutsPage>{return this.operation(cookieHeader,undefined,external);}
 async save(cookieHeader:string|null,value:BoardLayoutSaveInput,external?:AbortSignal):Promise<BoardLayoutsPage>{let input:BoardLayoutSaveInput;try{input=boardLayoutSaveInput(value);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}return this.operation(cookieHeader,input,external);}
 private async operation(header:string|null,input:BoardLayoutSaveInput|undefined,external?:AbortSignal):Promise<BoardLayoutsPage>{
  const cookie=typeof header==='string'?selectSourceCookie(header):null;if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);if(input)this.requireWrite();
  const controller=new AbortController(),signal=external?AbortSignal.any([controller.signal,external]):controller.signal;
  let timer:ReturnType<typeof setTimeout>|undefined,rejectAbort!:(e:unknown)=>void;
  const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});const abort=()=>rejectAbort(unavailable());signal.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>controller.abort(),5000);
  const json=async(path:string,session?:Session,submitted?:BoardLayoutSaveInput):Promise<unknown>=>{
   let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,disposed=false;
   const dispose=()=>{if(disposed||(!reader&&!response?.body))return;disposed=true;if(reader){cancel(reader);try{reader.releaseLock();}catch{/* Pending cancellation must be nonblocking. */}}else cancel(response?.body);};
   signal.addEventListener('abort',dispose,{once:true});
   try{
    if(signal.aborted)throw unavailable();const headers:Record<string,string>={Accept:'application/json',Cookie:cookie};if(session)headers['X-WP-Nonce']=session.restNonce;if(submitted)headers['Content-Type']='application/json';
    response=await this.fetcher(this.origin+path,{method:submitted?'POST':'GET',headers,...(submitted?{body:JSON.stringify(submitted)}:{}),cache:'no-store',redirect:'error',credentials:'omit',signal});if(signal.aborted)throw unavailable();
    const errors={400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',422:'INVALID_REQUEST'} as const;
    if(Object.hasOwn(errors,response.status))throw new CmsSourceError(errors[response.status as keyof typeof errors],response.status);
    if(response.status!==200||response.redirected||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('Content-Type')??''))throw unavailable();
    const encoding=(response.headers.get('Content-Encoding')??'identity').toLowerCase();if(!['identity','gzip','br','deflate'].includes(encoding))throw unavailable();
    const length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_BYTES))throw unavailable();const exact=encoding==='identity'&&length!==null?Number(length):null;
    reader=response.body?.getReader();if(!reader)throw unavailable();const chunks:Uint8Array[]=[];let size=0;
    for(;;){const part=await reader.read();if(signal.aborted)throw unavailable();if(part.done)break;if(!(part.value instanceof Uint8Array))throw unavailable();size+=part.value.byteLength;if(size>MAX_BYTES||(exact!==null&&size>exact))throw unavailable();chunks.push(part.value.slice());}
    if(exact!==null&&size!==exact)throw unavailable();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}const value=clientPermissionsJson(bytes);if(signal.aborted)throw unavailable();return value;
   }finally{signal.removeEventListener('abort',dispose);dispose();}
  };
  const authenticate=async():Promise<Session>=>{
   const row=object(await json('/wp-admin/admin-post.php?action=weact_board_layout_session'),['actor','restNonce','expiresAt']),actor=object(row.actor,['id','label']);
   if(!clientPermissionId(actor.id)||typeof row.restNonce!=='string'||!/^[A-Za-z0-9]{10}$/.test(row.restNonce)||typeof row.expiresAt!=='number'||!Number.isSafeInteger(row.expiresAt)||row.expiresAt<=Date.now()||row.expiresAt>Date.now()+365*86400000)throw unavailable();return {actorId:actor.id,label:clientPermissionLabel(actor.label),restNonce:row.restNonce,expiresAt:row.expiresAt};
  };
  const decode=(wire:unknown,session:Session):BoardLayoutsPage=>{let page:BoardLayoutsPage;try{page=boardLayoutsValue(wire);}catch{throw unavailable();}if(page.actor.id!==session.actorId||page.actor.label!==session.label)throw forbidden();return page;};
  const writable=(page:BoardLayoutsPage):void=>{this.requireWrite();if(!page.writesEnabled||!page.tabs.find(tab=>tab.resource===input!.resource)?.canEdit)throw forbidden();};
  const run=(async()=>{
   if(signal.aborted)throw unavailable();const initial=await authenticate(),path='/wp-json/weact/v1/next-cms/board-layouts',before=decode(await json(path,initial),initial);let after:BoardLayoutsPage;
   if(input){
    writable(before);
    // A stale pre-read can be a same-UUID replay. The native receipt writer arbitrates it.
    const committed=decode(await json(path+'/save',initial,input),initial);writable(committed);
    if(committed.version===input.version||committed.tabs.find(tab=>tab.resource===input.resource)?.layout!==input.layout)throw unavailable();
    for(let i=0;i<before.tabs.length;i++){const previous=before.tabs[i]!,current=committed.tabs[i]!;if(previous.resource!==current.resource||previous.label!==current.label||(previous.resource!==input.resource&&previous.layout!==current.layout))throw unavailable();if(previous.canEdit!==current.canEdit)throw forbidden();}
    after=decode(await json(path,initial),initial);writable(after);if(!same(committed,after))throw conflict();
   }else{after=decode(await json(path,initial),initial);if(!same(before,after))throw conflict();}
   const final=await authenticate();if(final.actorId!==initial.actorId||final.label!==initial.label)throw forbidden();if(initial.expiresAt<=Date.now()||final.expiresAt<=Date.now())throw new CmsSourceError('AUTH_REQUIRED',401);if(signal.aborted)throw unavailable();if(input)this.requireWrite();return this.attenuate(after);
  })();
  try{return await Promise.race([run,aborted]);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}
  finally{clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort();}
 }
}
