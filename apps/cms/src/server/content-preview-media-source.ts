import 'server-only';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {WordPressSource,CmsSourceError,type ValidatedSourceSession} from './wordpress-source';
import {WordPressMediaSource} from './media-source';
import {WordPressMediaLibrarySource} from './media-library-source';
import {summaryValue,resourceId} from './source-contract';
import {previewHtml,previewOwnerId} from './content-preview-value';
import {prepareForEditor} from './content-compatibility';
import {CMS_PREVIEW_MEDIA_MAX_BYTES,type CmsPreviewMediaInput,type CmsPreviewMediaResult} from '@/contracts/cms-preview-media';
import type {CmsMediaIdentity} from '@/contracts/media';
import type {CmsMediaLibraryItem} from '@/contracts/media-library';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
const JSON_MAX_BYTES=6*2*1024*1024+1024*1024;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
const conflict=()=>new CmsSourceError('CONFLICT',409);
const missing=()=>new CmsSourceError('NOT_FOUND',404);
function inputValue(value:CmsPreviewMediaInput):CmsPreviewMediaInput{
 try{
  if(!value||typeof value!=='object'||Array.isArray(value)||![null,Object.prototype].includes(Object.getPrototypeOf(value)))throw new Error();
  const keys=['resource','id','documentVersion','attachment','uuid','assetVersion','sha'];
  if(Reflect.ownKeys(value).length!==7||Reflect.ownKeys(value).some(key=>typeof key!=='string'||!keys.includes(key)))throw new Error();
  const resource=resourceId(value.resource);
  if(!previewOwnerId(value.id)||typeof value.documentVersion!=='string'||!/^sha256:[a-f0-9]{64}$/.test(value.documentVersion)||!Number.isSafeInteger(value.attachment)||value.attachment<1||!Number.isSafeInteger(value.assetVersion)||value.assetVersion<1||typeof value.uuid!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value.uuid)||typeof value.sha!=='string'||!/^[a-f0-9]{64}$/.test(value.sha))throw new Error();
  return {resource,id:value.id,documentVersion:value.documentVersion,attachment:value.attachment,uuid:value.uuid,assetVersion:value.assetVersion,sha:value.sha};
 }catch{throw new CmsSourceError('INVALID_REQUEST',400);}
}
function strictJson(bytes:Uint8Array):unknown{
 const raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes),value:unknown=JSON.parse(raw),objects:Set<string>[]=[];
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
function cancel(target:{cancel():Promise<unknown>}|null|undefined){try{if(target)void target.cancel().catch(()=>{});}catch{/* Never wait on producer cleanup. */}}
/** One static WebP frame, exact RIFF length and bounded, consistent chunk topology. */
function webpStructure(bytes:Buffer):boolean{
 if(bytes.length<20||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP'||bytes.readUInt32LE(4)+8!==bytes.length)return false;
 let at=12,images=0,flags:number|undefined,canvasWidth=0,canvasHeight=0,frameWidth=0,frameHeight=0,frameType='';const seen=new Set<string>();
 while(at<bytes.length){
  if(at+8>bytes.length)return false;const type=bytes.toString('ascii',at,at+4),size=bytes.readUInt32LE(at+4),end=at+8+size+(size%2),payload=at+8;
  if(end>bytes.length||seen.has(type)||!['VP8 ','VP8L','VP8X','ALPH','ICCP','EXIF','XMP '].includes(type))return false;seen.add(type);
  if(type==='VP8X'){
   if(at!==12||size!==10||(bytes[payload]!&0xc3)!==0||bytes[payload+1]!==0||bytes[payload+2]!==0||bytes[payload+3]!==0)return false;
   flags=bytes[payload]!;canvasWidth=bytes.readUIntLE(payload+4,3)+1;canvasHeight=bytes.readUIntLE(payload+7,3)+1;
  }else if(type==='VP8 '||type==='VP8L'){
   if(++images!==1)return false;frameType=type;
   if(type==='VP8 '){if(size<10||(bytes[payload]!&1)!==0||bytes[payload+3]!==0x9d||bytes[payload+4]!==1||bytes[payload+5]!==0x2a)return false;frameWidth=bytes.readUInt16LE(payload+6)&0x3fff;frameHeight=bytes.readUInt16LE(payload+8)&0x3fff;}
   else{if(size<5||bytes[payload]!==0x2f)return false;const bits=bytes.readUInt32LE(payload+1);if(bits>>>29)return false;frameWidth=(bits&0x3fff)+1;frameHeight=((bits>>>14)&0x3fff)+1;}
  }else{
   if(flags===undefined||size===0)return false;
   if(type==='ALPH'){const header=bytes[payload]!;if(!(flags&0x10)||images||size<2||(header&0xc0)!==0||(header&3)>1||((header>>>4)&3)>1)return false;if((header&3)===0&&size!==1+canvasWidth*canvasHeight)return false;}
   else if(type==='ICCP'){if(!(flags&0x20)||images)return false;}else if(type==='EXIF'){if(!(flags&8)||images!==1)return false;}else if(type==='XMP '){if(!(flags&4)||images!==1)return false;}
  }
  if(size%2&&bytes[end-1]!==0)return false;at=end;
 }
 if(at!==bytes.length||images!==1||!frameWidth||!frameHeight)return false;
 if(flags!==undefined){if(canvasWidth!==frameWidth||canvasHeight!==frameHeight||!!(flags&0x20)!==seen.has('ICCP')||!!(flags&8)!==seen.has('EXIF')||!!(flags&4)!==seen.has('XMP '))return false;if(frameType==='VP8 '&&!!(flags&0x10)!==seen.has('ALPH'))return false;}
 return !(frameType==='VP8L'&&seen.has('ALPH'));
}
export class ContentPreviewMediaSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 private async buffer(url:string,init:RequestInit,signal:AbortSignal,binary:boolean):Promise<Uint8Array>{
  let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
  const cleanup=()=>{cancel(reader??response?.body);try{reader?.releaseLock();}catch{/* A stalled stream does not retain the result. */}};
  signal.addEventListener('abort',cleanup,{once:true});
  try{
   if(signal.aborted)throw unavailable();response=await this.fetcher(url,{...init,signal:init.signal?AbortSignal.any([signal,init.signal]):signal});if(signal.aborted)throw unavailable();
   const errors={400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',422:'UNSUPPORTED_CONTENT'} as const;
   if(Object.hasOwn(errors,response.status))throw new CmsSourceError(errors[response.status as keyof typeof errors],response.status);
   if(response.status!==200||response.redirected||!(binary?/^image\/webp(?:\s*;|$)/i:/^application\/json(?:\s*;|$)/i).test(response.headers.get('content-type')??''))throw unavailable();
   const max=binary?CMS_PREVIEW_MEDIA_MAX_BYTES:JSON_MAX_BYTES,length=response.headers.get('content-length');
   if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>max||(binary&&Number(length)<12)))throw unavailable();
   reader=response.body?.getReader();if(!reader)throw unavailable();const chunks:Uint8Array[]=[];let size=0;
   for(;;){const next=await reader.read();if(signal.aborted)throw unavailable();if(next.done)break;if(!(next.value instanceof Uint8Array))throw unavailable();size+=next.value.byteLength;if(size>max||(length!==null&&size>Number(length)))throw unavailable();chunks.push(next.value);}
   if((binary&&size<12)||(length!==null&&size!==Number(length)))throw unavailable();const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}return bytes;
  }finally{signal.removeEventListener('abort',cleanup);cleanup();}
 }
 private transport(signal:AbortSignal):Fetcher{
  return async(url,init)=>{
   const path=url.slice(this.origin.length);
   if(!url.startsWith(this.origin+'/')||!['/wp-admin/admin-post.php?action=weact_cms_session','/wp-json/weact/v1/next-cms/media-library?','/wp-json/weact/v1/next-cms/media?'].some(allowed=>allowed.endsWith('?')?path.startsWith(allowed):path===allowed))throw unavailable();
   const binary=path.startsWith('/wp-json/weact/v1/next-cms/media?'),bytes=await this.buffer(url,init,signal,binary);
   return binary?new Response(new Uint8Array(bytes),{headers:{'content-type':'image/webp','content-length':String(bytes.length)}}):Response.json(strictJson(bytes));
  };
 }
 private async canonical(session:ValidatedSourceSession,input:CmsPreviewMediaInput,signal:AbortSignal){
  const bytes=await this.buffer(this.origin+'/wp-json/weact/v1/next-cms/detail?'+new URLSearchParams({resource:input.resource,id:input.id.slice(3),format:'canonical'}),{method:'GET',headers:{Accept:'application/json',Cookie:session.cookie,'X-WP-Nonce':session.restNonce},cache:'no-store',redirect:'error'},signal,false);
  const raw=strictJson(bytes);let summary,html:string,rights:unknown;
  try{summary=summaryValue(raw,input.resource,false);if(summary.id!==input.id||!raw||typeof raw!=='object')throw unavailable();const row=raw as Record<string,unknown>;if(typeof row.html!=='string'||!row.html.isWellFormed())throw unavailable();html=row.html;const ops=row.operations as Record<string,boolean>;rights={view:ops.view,create:ops.create,edit:ops.edit,delete:ops.delete};}catch{throw unavailable();}
  if(summary.status==='trash')throw new CmsSourceError('FORBIDDEN',403);if(summary.version!==input.documentVersion)throw conflict();
  const context={resource:input.resource,id:input.id},prepared=prepareForEditor(html,context),proof=previewHtml(prepared.html,html,context);
  const expected=JSON.stringify([String(input.attachment),input.uuid,String(input.assetVersion),input.sha]);
  if(!proof.references.includes(expected)){if(proof.references.some(reference=>JSON.parse(reference)[0]===String(input.attachment)))throw conflict();throw missing();}
  return {summary,rights,html};
 }
 private async item(session:ValidatedSourceSession,input:CmsPreviewMediaInput,signal:AbortSignal):Promise<CmsMediaLibraryItem>{
  const source=new WordPressMediaLibrarySource(this.origin,this.transport(signal)),seen=new Set<number>();let total:number|undefined;
  for(let page=1;page<=20;page++){
   if(signal.aborted)throw unavailable();const result=await source.read({resource:input.resource,id:input.id,page,perPage:50},session);
   if(total!==undefined&&result.total!==total)throw conflict();total=result.total;
   for(const item of result.items){if(seen.has(item.id))throw conflict();seen.add(item.id);if(item.id===input.attachment){
    if(item.image.uuid!==input.uuid||item.image.version!==input.assetVersion||item.image.sha!==input.sha)throw conflict();
    if(item.width*item.height>40000000||!item.alt.isWellFormed()||!item.caption.isWellFormed())throw unavailable();return item;
   }}
   if(!result.hasMore)break;
  }
  throw missing();
 }
 async read(cookie:string|null,value:CmsPreviewMediaInput,external?:AbortSignal):Promise<CmsPreviewMediaResult>{
  const input=inputValue(value),selected=selectSourceCookie(cookie);if(!selected)throw new CmsSourceError('AUTH_REQUIRED',401);
  const controller=new AbortController(),signal=external?AbortSignal.any([controller.signal,external]):controller.signal;
  let rejectAbort!:(error:unknown)=>void;const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});const abort=()=>rejectAbort(unavailable());if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>controller.abort(),5000);
  const operation=(async()=>{
   const auth=new WordPressSource(this.origin,this.transport(signal)),session=await auth.authenticate(selected),before=await this.canonical(session,input,signal),approved=await this.item(session,input,signal);
   const identity:CmsMediaIdentity={resource:input.resource,id:input.id,attachment:input.attachment,uuid:input.uuid,version:input.assetVersion,sha:input.sha,variant:'detail_960'};
   const bytes=await new WordPressMediaSource(this.origin,this.transport(signal)).read(identity,session),buffer=Buffer.from(bytes);
   if(!webpStructure(buffer)||createHash('sha256').update(bytes).digest('hex')!==input.sha)throw unavailable();
   const decoder=sharp(buffer,{limitInputPixels:40000000,failOn:'error',animated:false});let destroyed=false;
   const destroy=()=>{if(!destroyed){destroyed=true;decoder.destroy();}};
   signal.addEventListener('abort',destroy,{once:true});
   try{
    if(signal.aborted)throw unavailable();const metadata=await decoder.metadata();
    if(metadata.format!=='webp'||metadata.width!==approved.width||metadata.height!==approved.height||(metadata.pages!==undefined&&metadata.pages!==1))throw unavailable();
    // Force pixel decoding; header metadata alone does not prove an intact bitstream.
    const decoded=await decoder.raw().toBuffer({resolveWithObject:true});if(decoded.info.width!==approved.width||decoded.info.height!==approved.height)throw unavailable();
   }finally{signal.removeEventListener('abort',destroy);destroy();}
   if(signal.aborted)throw unavailable();let current:CmsMediaLibraryItem;
   try{current=await this.item(session,input,signal);}catch(error){if(error instanceof CmsSourceError&&error.status===404)throw conflict();throw error;}
   if(JSON.stringify(current)!==JSON.stringify(approved))throw conflict();
   const fresh=await auth.authenticate(selected);if(fresh.actorId!==session.actorId)throw new CmsSourceError('FORBIDDEN',403);
   let after:Awaited<ReturnType<ContentPreviewMediaSource['canonical']>>;
   try{after=await this.canonical(fresh,input,signal);}catch(error){if(error instanceof CmsSourceError&&[404,422].includes(error.status))throw conflict();throw error;}
   if(JSON.stringify(before)!==JSON.stringify(after))throw conflict();if(signal.aborted)throw unavailable();if(session.expiresAt<=Date.now()||fresh.expiresAt<=Date.now())throw new CmsSourceError('AUTH_REQUIRED',401);
   return {bytes,mime:'image/webp' as const,width:approved.width,height:approved.height};
  })();
  try{return await Promise.race([operation,aborted]);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}finally{clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort();}
 }
}
