import 'server-only';
import type {PublicStoriesPage,PublicStoriesQuery} from '@/contracts/public-stories';
import {loadConfig} from './config';
import {PublicContentSourceError} from './public-content-source';
import {publicStoriesJson,publicStoriesQuery,publicStoriesValue} from './public-stories-value';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
/** Bounded 24-row plain teasers, including the WordPress JSON Unicode escaping allowance. */
export const PUBLIC_STORIES_RESPONSE_LIMIT=512*1024;
const unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
/** Anonymous ordered receipts only: no authenticated CMS adapter or endpoint fallback. */
export class PublicStoriesSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 async list(input:PublicStoriesQuery):Promise<PublicStoriesPage>{
  let query:PublicStoriesQuery;try{query=publicStoriesQuery(input);}catch{throw new PublicContentSourceError('INVALID_REQUEST',400);}
  const url=this.origin+'/wp-json/weact/v1/public-cms/stories?'+new URLSearchParams({category:query.category,page:String(query.page)});
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,body:ReadableStream<Uint8Array>|null|undefined;
  const dispose=()=>{if(reader){const current=reader;reader=undefined;try{void current.cancel().catch(()=>{});}catch{/* Cleanup never replaces a safe result. */}try{current.releaseLock();}catch{/* Pending reads cannot extend the total deadline. */}}else if(body){const current=body;body=undefined;try{void current.cancel().catch(()=>{});}catch{/* Unacquired and late responses are also released without waiting. */}}};
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
  const request=async():Promise<PublicStoriesPage>=>{
   const response=await this.fetcher(url,{method:'GET',headers:{Accept:'application/json'},credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});body=response.body;
   if(controller.signal.aborted){dispose();throw unavailable();}
   if([401,403,404].includes(response.status))throw new PublicContentSourceError('NOT_FOUND',404);
   if(response.status===400)throw new PublicContentSourceError('INVALID_REQUEST',400);
   if(response.status===409)throw new PublicContentSourceError('CONFLICT',409);
   if(response.status!==200||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')??''))throw unavailable();
   const length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>PUBLIC_STORIES_RESPONSE_LIMIT))throw unavailable();
   reader=body?.getReader();if(!reader)throw unavailable();body=undefined;let size=0;const chunks:Uint8Array[]=[];
   for(;;){const chunk=await reader.read();if(controller.signal.aborted)throw unavailable();if(chunk.done)break;if(!(chunk.value instanceof Uint8Array))throw unavailable();size+=chunk.value.byteLength;if(size>PUBLIC_STORIES_RESPONSE_LIMIT||(length!==null&&size>Number(length)))throw unavailable();chunks.push(chunk.value.slice());}
   if(length!==null&&size!==Number(length))throw unavailable();
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const value=publicStoriesValue(publicStoriesJson(bytes),query);dispose();return value;
  };
  const operation=(async()=>{const first=await request(),current=await request();if(controller.signal.aborted)throw unavailable();if(JSON.stringify(first)!==JSON.stringify(current))throw new PublicContentSourceError('CONFLICT',409);return current;})();
  try{return await Promise.race([operation,deadline]);}catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}finally{clearTimeout(timer);controller.abort();dispose();}
 }
}
