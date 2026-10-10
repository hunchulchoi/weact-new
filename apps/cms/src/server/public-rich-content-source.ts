import 'server-only';
import type {PublicRichContentReceipt} from '@/contracts/public-rich-content';
import {loadConfig} from './config';
import {publicRichContentId} from './public-rich-content-value';
import {publicRichContentJson,publicRichContentValue,PUBLIC_RICH_CONTENT_RESPONSE_LIMIT} from './public-rich-content-value';
export {PUBLIC_RICH_CONTENT_RESPONSE_LIMIT} from './public-rich-content-value';
import {PublicContentSourceError} from './public-content-source';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
/** A bounded WordPress JSON escaping allowance, separate from text field limits. */
// Document validation retains its separate 2MiB bound; envelope is 4MiB.
const unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
function wireKey(value:unknown):string{
 const ordered=(input:unknown):unknown=>Array.isArray(input)?input.map(ordered):input!==null&&typeof input==='object'?Object.fromEntries(Object.keys(input).sort().map(key=>[key,ordered((input as Record<string,unknown>)[key])])):input;
 return JSON.stringify(ordered(value));
}
/** Anonymous read-only source. Constructor origins pass the existing server allowlist. */
export class PublicRichContentSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 async detail(publicId:string):Promise<PublicRichContentReceipt>{
  if(!publicRichContentId(publicId))throw new PublicContentSourceError('INVALID_REQUEST',400);
  const controller=new AbortController(),expiresAt=Date.now()+5000;
  const expired=()=>controller.signal.aborted||Date.now()>=expiresAt;
  let timer:ReturnType<typeof setTimeout>|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,body:ReadableStream<Uint8Array>|null|undefined;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
  const dispose=()=>{if(reader){const current=reader;reader=undefined;try{void current.cancel().catch(()=>{});}catch{/* Cleanup cannot replace a safe response. */}try{current.releaseLock();}catch{/* A pending stream read cannot extend the caller deadline. */}}else if(body){const current=body;body=undefined;try{void current.cancel().catch(()=>{});}catch{/* Unacquired response cleanup must also remain nonblocking. */}}};
  const request=async():Promise<{receipt:PublicRichContentReceipt;wire:string}>=>{
   const response=await this.fetcher(this.origin+'/wp-json/weact/v1/public-cms/content-bodies/'+publicId,{method:'GET',headers:{Accept:'application/json'},credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
   body=response.body;
   if(expired()){dispose();throw unavailable();}
   if([401,403,404].includes(response.status))throw new PublicContentSourceError('NOT_FOUND',404);
   if(response.status===400)throw new PublicContentSourceError('INVALID_REQUEST',400);
   if(response.status===409)throw new PublicContentSourceError('CONFLICT',409);
   if(response.status!==200||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')??''))throw unavailable();
   const length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>PUBLIC_RICH_CONTENT_RESPONSE_LIMIT))throw unavailable();
   reader=body?.getReader();if(!reader)throw unavailable();body=undefined;let size=0;const chunks:Uint8Array[]=[];
   for(;;){const chunk=await reader.read();if(expired())throw unavailable();if(chunk.done)break;if(!(chunk.value instanceof Uint8Array))throw unavailable();size+=chunk.value.byteLength;if(size>PUBLIC_RICH_CONTENT_RESPONSE_LIMIT||(length!==null&&size>Number(length)))throw unavailable();chunks.push(chunk.value.slice());}
   if(length!==null&&size!==Number(length))throw unavailable();
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const raw=publicRichContentJson(bytes),receipt=publicRichContentValue(raw,publicId),wire=wireKey(raw);if(expired())throw unavailable();dispose();return {receipt,wire};
  };
  const operation=(async()=>{const first=await request();if(expired())throw unavailable();const current=await request();if(expired())throw unavailable();if(first.wire!==current.wire)throw new PublicContentSourceError('CONFLICT',409);return current.receipt;})();
  try{return await Promise.race([operation,deadline]);}catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}
  finally{clearTimeout(timer);controller.abort();dispose();}
 }
}
