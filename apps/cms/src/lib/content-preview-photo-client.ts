import {CMS_PREVIEW_MEDIA_MAX_BYTES,type CmsPreviewMediaInput,type CmsPreviewMediaResult} from '@/contracts/cms-preview-media';
import {EditorRequestError} from './editor/request-error';
const RESOURCES=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
const KEYS=['resource','id','documentVersion','attachment','uuid','assetVersion','sha'];
const unavailable=()=>new EditorRequestError('SOURCE_UNAVAILABLE');
function inputValue(value:CmsPreviewMediaInput):CmsPreviewMediaInput{
 if(!value||typeof value!=='object'||Array.isArray(value)||Reflect.ownKeys(value).length!==7||Reflect.ownKeys(value).some(key=>typeof key!=='string'||!KEYS.includes(key))
  ||!RESOURCES.includes(value.resource)||!/^wp:[1-9][0-9]{0,14}$/.test(value.id)||!Number.isSafeInteger(Number(value.id.slice(3)))
  ||!/^sha256:[a-f0-9]{64}$/.test(value.documentVersion)||!Number.isSafeInteger(value.attachment)||value.attachment<1||!Number.isSafeInteger(value.assetVersion)||value.assetVersion<1
  ||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value.uuid)||!/^[a-f0-9]{64}$/.test(value.sha))throw new EditorRequestError('INVALID_REQUEST');
 return {...value};
}
function cancelBody(body:ReadableStream<Uint8Array>|null|undefined){if(body)try{void Promise.resolve(body.cancel()).catch(()=>{});}catch{/* Never await transport cleanup. */}}
function cancelReader(reader:ReadableStreamDefaultReader<Uint8Array>|undefined){if(reader)try{void Promise.resolve(reader.cancel()).catch(()=>{});}catch{/* Cleanup cannot mask a valid result. */}}
function headerInteger(value:string|null,max:number):number{
 if(value===null||!/^[1-9][0-9]*$/.test(value)||!Number.isSafeInteger(Number(value))||Number(value)>max)throw unavailable();return Number(value);
}
/** The BFF alone chooses the storage object; callers can supply only its canonical identity. */
export async function requestContentPreviewPhoto(identity:CmsPreviewMediaInput,caller:AbortSignal):Promise<CmsPreviewMediaResult>{
 const input=inputValue(identity);if(caller.aborted)throw unavailable();
 const query=new URLSearchParams({resource:input.resource,documentVersion:input.documentVersion,attachment:String(input.attachment),uuid:input.uuid,assetVersion:String(input.assetVersion),sha:input.sha});
 const controller=new AbortController();let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
 let timer:ReturnType<typeof setTimeout>|undefined,reject!:(error:Error)=>void;
 const canceled=new Promise<never>((_,fail)=>{reject=fail;});
 const abort=()=>{controller.abort();cancelReader(reader);reject(unavailable());};
 caller.addEventListener('abort',abort,{once:true});timer=setTimeout(abort,15000);
 const operation=(async()=>{
  // Skip a read canceled by a synchronous layout cleanup (including StrictMode).
  await Promise.resolve();if(controller.signal.aborted)throw unavailable();
  response=await fetch('/api/cms/content/'+encodeURIComponent(input.id)+'/preview-photo?'+query,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Accept:'image/webp'}});
  if(controller.signal.aborted){cancelBody(response.body);throw unavailable();}
  if(response.status!==200)throw new EditorRequestError(({400:'INVALID_REQUEST',401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT',422:'UNSUPPORTED_CONTENT'} as Record<number,string>)[response.status]??'SOURCE_UNAVAILABLE');
  if(response.redirected||response.headers.get('content-type')!=='image/webp')throw unavailable();
  const width=headerInteger(response.headers.get('X-Weact-Image-Width'),960),height=headerInteger(response.headers.get('X-Weact-Image-Height'),16384);
  if(width*height>40000000)throw unavailable();
  const length=response.headers.get('content-length'),declared=length===null?null:headerInteger(length,CMS_PREVIEW_MEDIA_MAX_BYTES);
  if(declared!==null&&declared<12)throw unavailable();
  reader=response.body?.getReader();if(!reader)throw unavailable();const chunks:Uint8Array[]=[];let size=0;
  for(;;){
   const part=await reader.read();if(controller.signal.aborted)throw unavailable();if(part.done)break;
   if(!ArrayBuffer.isView(part.value)||Object.prototype.toString.call(part.value)!=='[object Uint8Array]')throw unavailable();
   size+=part.value.byteLength;if(size>CMS_PREVIEW_MEDIA_MAX_BYTES||(declared!==null&&size>declared))throw unavailable();chunks.push(new Uint8Array(part.value));
  }
  if(size<12||declared!==null&&size!==declared)throw unavailable();const bytes=new Uint8Array(size);let at=0;for(const part of chunks){bytes.set(part,at);at+=part.byteLength;}
  if(controller.signal.aborted)throw unavailable();return {bytes,mime:'image/webp' as const,width,height};
 })();
 try{return await Promise.race([operation,canceled]);}
 catch(error){if(error instanceof EditorRequestError)throw error;throw unavailable();}
 finally{clearTimeout(timer);caller.removeEventListener('abort',abort);controller.abort();if(reader){cancelReader(reader);try{reader.releaseLock();}catch{/* Pending ignored reads do not block cleanup. */}}else cancelBody(response?.body);}
}
