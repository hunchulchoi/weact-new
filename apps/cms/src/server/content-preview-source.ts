import 'server-only';
import {loadConfig} from './config';
import {WordPressSource,CmsSourceError} from './wordpress-source';
import {summaryValue} from './source-contract';
import {previewInput,previewOwnerId,previewHtml} from './content-preview-value';
import {prepareForEditor} from './content-compatibility';
import type {CmsPreviewInput,CmsPreviewResult} from '@/contracts/cms-preview';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
// Match the native detail transport envelope, including bounded legacy titles/media metadata.
const SOURCE_MAX_BYTES=6*2*1024*1024+1024*1024;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
function strictJson(raw:string):unknown{
 const value:unknown=JSON.parse(raw),objects:Set<string>[]=[];
 for(let i=0;i<raw.length;i++){
  if(raw[i]==='{'){objects.push(new Set());continue;}if(raw[i]==='}'){objects.pop();continue;}
  if(raw[i]==='"'){
   const start=i++;for(;i<raw.length;i++){if(raw[i]==='\\'){i++;continue;}if(raw[i]==='"')break;}
   let next=i+1;while(/[\t\r\n ]/.test(raw[next]??'')&&next<raw.length)next++;
   if(raw[next]===':'){const key=JSON.parse(raw.slice(start,i+1)) as string,current=objects.at(-1);if(!current||current.has(key))throw unavailable();current.add(key);}
  }else if(/[-0-9]/.test(raw[i]!)){
   const start=i;while(i+1<raw.length&&!/[\t\r\n ,}\]]/.test(raw[i+1]!))i++;
   if(!/^(?:0|[1-9][0-9]*)$/.test(raw.slice(start,i+1)))throw unavailable();
  }
 }
 return value;
}
function cleanup(target:{cancel():Promise<unknown>}|null|undefined){try{if(target)void target.cancel().catch(()=>{});}catch{/* Cancellation is bounded by its caller, not the producer. */}}
export class ContentPreviewSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 private async json(url:string,init:RequestInit,signal:AbortSignal):Promise<unknown>{
  let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
  const cancel=()=>{cleanup(reader??response?.body);try{reader?.releaseLock();}catch{/* Pending producer ignored cancellation. */}};
  signal.addEventListener('abort',cancel,{once:true});
  try{
   if(signal.aborted)throw unavailable();response=await this.fetcher(url,{...init,signal:init.signal?AbortSignal.any([signal,init.signal]):signal});if(signal.aborted)throw unavailable();
   const errors={400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',422:'UNSUPPORTED_CONTENT'} as const;
   if(Object.hasOwn(errors,response.status))throw new CmsSourceError(errors[response.status as keyof typeof errors],response.status);
   if(response.status!==200||response.redirected||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')??''))throw unavailable();
   const length=response.headers.get('content-length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>SOURCE_MAX_BYTES))throw unavailable();
   reader=response.body?.getReader();if(!reader)throw unavailable();const chunks:Uint8Array[]=[];let size=0;
   for(;;){const result=await reader.read();if(signal.aborted)throw unavailable();if(result.done)break;if(!(result.value instanceof Uint8Array))throw unavailable();size+=result.value.byteLength;if(size>SOURCE_MAX_BYTES||(length!==null&&size>Number(length)))throw unavailable();chunks.push(result.value);}
   if(length!==null&&size!==Number(length))throw unavailable();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   return strictJson(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  }finally{signal.removeEventListener('abort',cancel);cancel();}
 }
 private authenticate(cookie:string|null,signal:AbortSignal){
  return new WordPressSource(this.origin,async(url,init)=>{
   if(url!==this.origin+'/wp-admin/admin-post.php?action=weact_cms_session')throw unavailable();
   return Response.json(await this.json(url,init,signal));
  }).authenticate(cookie);
 }
 private async detail(session:Awaited<ReturnType<WordPressSource['authenticate']>>,id:string,input:CmsPreviewInput,signal:AbortSignal){
  const raw=await this.json(this.origin+'/wp-json/weact/v1/next-cms/detail?'+new URLSearchParams({resource:input.resource,id:id.slice(3),format:'canonical'}),{method:'GET',headers:{Accept:'application/json',Cookie:session.cookie,'X-WP-Nonce':session.restNonce},cache:'no-store',redirect:'error'},signal);
  let summary,html:string;try{summary=summaryValue(raw,input.resource,false);if(summary.id!==id||!raw||typeof raw!=='object'||typeof(raw as Record<string,unknown>).html!=='string'||!((raw as Record<string,unknown>).html as string).isWellFormed())throw unavailable();html=(raw as Record<string,unknown>).html as string;}catch{throw unavailable();}
  if(summary.status==='trash')throw new CmsSourceError('FORBIDDEN',403);if(summary.version!==input.version)throw new CmsSourceError('CONFLICT',409);
  // Local write masks do not erase the upstream rights snapshot used for this fence.
  const ops=(raw as Record<string,unknown>).operations as Record<string,boolean>;
  return {summary,html,rights:{view:ops.view,create:ops.create,edit:ops.edit,delete:ops.delete}};
 }
 async preview(cookie:string|null,id:string,value:CmsPreviewInput,external?:AbortSignal):Promise<CmsPreviewResult>{
  if(!previewOwnerId(id))throw new CmsSourceError('INVALID_REQUEST',400);const input=previewInput(value),controller=new AbortController();
  const signal=external?AbortSignal.any([controller.signal,external]):controller.signal;
  let timer:ReturnType<typeof setTimeout>|undefined;
  let rejectAbort!:(error:unknown)=>void;
  const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
  const abort=()=>rejectAbort(unavailable());if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
  timer=setTimeout(()=>controller.abort(),5000);
  const operation=(async()=>{
   const session=await this.authenticate(cookie,signal),before=await this.detail(session,id,input,signal);
   const context={resource:input.resource,id},title=before.rights.edit?input.title:before.summary.title.trim();
   if(!before.rights.edit&&input.title!==title)throw new CmsSourceError('CONFLICT',409);
   const reviewed=before.rights.edit?input.html:prepareForEditor(before.html,context).html;
   const prepared=previewHtml(reviewed,before.html,context);
   const fresh=await this.authenticate(cookie,signal);if(fresh.actorId!==session.actorId)throw new CmsSourceError('FORBIDDEN',403);
   const after=await this.detail(fresh,id,input,signal);
   if(before.html!==after.html||JSON.stringify(before.summary)!==JSON.stringify(after.summary)||JSON.stringify(before.rights)!==JSON.stringify(after.rights))throw new CmsSourceError('CONFLICT',409);
   if(signal.aborted)throw unavailable();if(session.expiresAt<=Date.now()||fresh.expiresAt<=Date.now())throw new CmsSourceError('AUTH_REQUIRED',401);
   return {id,...input,title,html:prepared.html,...(prepared.photos.length?{photos:prepared.photos}:{})};
  })();
  try{return await Promise.race([operation,aborted]);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}finally{clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort();}
 }
}
