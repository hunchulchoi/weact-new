import 'server-only';
import type {PublicSearchPage,PublicSearchQuery} from '@/contracts/public-search';
import {loadConfig,ConfigError} from './config';
import {publicSearchQuery,publicSearchJson,publicSearchValue} from './public-search-value';
import {PublicContentSourceError} from './public-content-source';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
/** A bounded WordPress JSON escaping allowance, separate from text field limits. */
export const PUBLIC_SEARCH_RESPONSE_LIMIT=512*1024;
const unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
/** Anonymous read-only source. Constructor origins pass the existing server allowlist. */
export class PublicSearchSource{
 private readonly origin:string;
 private readonly path:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch,backend?:'wordpress'|'native'){
  const config=loadConfig({...process.env,WEACT_API_BASE_URL:origin});this.origin=config.sourceOrigin;
  const selected=backend??config.searchBackend??'wordpress';
  if(selected!=='wordpress'&&selected!=='native')throw new ConfigError();
  this.path=selected==='native'?'/native-search':'/wp-json/weact/v1/search';
 }
 async search(input:PublicSearchQuery):Promise<PublicSearchPage>{
  let query:PublicSearchQuery;try{query=publicSearchQuery(input);}catch{throw new PublicContentSourceError('INVALID_REQUEST',400);}
  const url=this.origin+this.path+'?'+new URLSearchParams({q:query.q,page:String(query.page),mode:query.mode});
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,body:ReadableStream<Uint8Array>|null|undefined;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
  const dispose=()=>{if(reader){const current=reader;reader=undefined;try{void current.cancel().catch(()=>{});}catch{/* Cleanup cannot replace a safe response. */}try{current.releaseLock();}catch{/* A pending stream read cannot extend the caller deadline. */}}else if(body){const current=body;body=undefined;try{void current.cancel().catch(()=>{});}catch{/* Unacquired response cleanup must also remain nonblocking. */}}};
  const request=async():Promise<PublicSearchPage>=>{
   const response=await this.fetcher(url,{method:'GET',headers:{Accept:'application/json'},credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
   body=response.body;
   if(controller.signal.aborted){dispose();throw unavailable();}
   if([401,403,404].includes(response.status))throw new PublicContentSourceError('NOT_FOUND',404);
   if(response.status===400)throw new PublicContentSourceError('INVALID_REQUEST',400);
   if(response.status===409)throw new PublicContentSourceError('CONFLICT',409);
   if(response.status!==200||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')??''))throw unavailable();
   const length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>PUBLIC_SEARCH_RESPONSE_LIMIT))throw unavailable();
   const encoding=response.headers.get('Content-Encoding')?.trim().toLowerCase();
   if(encoding&& !['identity','gzip','br','deflate'].includes(encoding))throw unavailable();
   const decodedLength=encoding&&encoding!=='identity'?null:length;
   reader=body?.getReader();if(!reader)throw unavailable();body=undefined;let size=0;const chunks:Uint8Array[]=[];
   for(;;){const chunk=await reader.read();if(controller.signal.aborted)throw unavailable();if(chunk.done)break;if(!(chunk.value instanceof Uint8Array))throw unavailable();size+=chunk.value.byteLength;if(size>PUBLIC_SEARCH_RESPONSE_LIMIT||(decodedLength!==null&&size>Number(decodedLength)))throw unavailable();chunks.push(chunk.value.slice());}
   if(decodedLength!==null&&size!==Number(decodedLength))throw unavailable();
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const value=publicSearchValue(publicSearchJson(bytes),query);dispose();return value;
  };
  // Native ranking can change between reads. A single native search is authoritative.
  const operation=request();
  try{return await Promise.race([operation,deadline]);}catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}
  finally{clearTimeout(timer);controller.abort();dispose();}
 }
}
