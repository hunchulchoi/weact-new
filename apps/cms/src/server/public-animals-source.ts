import 'server-only';
import type {PublicAnimalsPage,PublicAnimalsQuery} from '@/contracts/public-animals';
import {loadConfig} from './config';
import {publicAnimalsJson,publicAnimalsQuery,publicAnimalsValue} from './public-animals-value';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
export const PUBLIC_ANIMALS_RESPONSE_LIMIT=20*1024*1024+64*1024;
export class PublicAnimalsSourceError extends Error{
 constructor(public readonly code:'INVALID_REQUEST'|'NOT_FOUND'|'CONFLICT'|'SOURCE_UNAVAILABLE',public readonly status:400|404|409|503){super('공개된 친구 목록을 확인할 수 없습니다.');this.name='PublicAnimalsSourceError';}
}
const unavailable=()=>new PublicAnimalsSourceError('SOURCE_UNAVAILABLE',503);
/** The native public endpoint is the sole visibility authority. No authenticated fallback. */
export class PublicAnimalsSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 async list(input:PublicAnimalsQuery):Promise<PublicAnimalsPage>{
  let query:PublicAnimalsQuery;try{query=publicAnimalsQuery(input);}catch{throw new PublicAnimalsSourceError('INVALID_REQUEST',400);}
  const params=new URLSearchParams({tab:query.tab,offset:String((query.page-1)*24),limit:'24'});
  if(query.q!=='')params.set('q',query.q);if(query.species!==null)params.set('species',query.species);if(query.sex!==null)params.set('sex',query.sex);
  for(const[native,key]of[['min_age','minAge'],['max_age','maxAge'],['min_weight','minWeight'],['max_weight','maxWeight']] as const)if(query[key]!==null)params.set(native,String(query[key]));
  const url=this.origin+'/wp-json/weact/v1/animals?'+params,controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,body:ReadableStream<Uint8Array>|null|undefined;
  const dispose=()=>{if(reader){const current=reader;reader=undefined;try{void current.cancel().catch(()=>{});}catch{/* Cleanup is bounded and never replaces the result. */}try{current.releaseLock();}catch{/* Pending ignored reads do not hold the caller. */}}else if(body){const current=body;body=undefined;try{void current.cancel().catch(()=>{});}catch{/* Also release unacquired and late bodies exactly once. */}}};
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
  const read=async():Promise<{wire:unknown;page:PublicAnimalsPage}>=>{
   const response=await this.fetcher(url,{method:'GET',headers:{Accept:'application/json'},credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});body=response.body;
   if(controller.signal.aborted){dispose();throw unavailable();}
   if([401,403,404].includes(response.status))throw new PublicAnimalsSourceError('NOT_FOUND',404);if([400,422].includes(response.status))throw new PublicAnimalsSourceError('INVALID_REQUEST',400);if(response.status===409)throw new PublicAnimalsSourceError('CONFLICT',409);
   if(response.status!==200||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')??''))throw unavailable();
   const length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>PUBLIC_ANIMALS_RESPONSE_LIMIT))throw unavailable();
   reader=body?.getReader();if(!reader)throw unavailable();body=undefined;const chunks:Uint8Array[]=[];let size=0;
   for(;;){const chunk=await reader.read();if(controller.signal.aborted)throw unavailable();if(chunk.done)break;if(!(chunk.value instanceof Uint8Array))throw unavailable();size+=chunk.value.byteLength;if(size>PUBLIC_ANIMALS_RESPONSE_LIMIT||(length!==null&&size>Number(length)))throw unavailable();chunks.push(chunk.value.slice());}
   if(length!==null&&size!==Number(length))throw unavailable();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const wire=publicAnimalsJson(bytes),page=publicAnimalsValue(wire,query);dispose();return {wire,page};
  };
  const operation=(async()=>{const first=await read(),current=await read();if(controller.signal.aborted)throw unavailable();if(JSON.stringify(first.wire)!==JSON.stringify(current.wire))throw new PublicAnimalsSourceError('CONFLICT',409);return current.page;})();
  try{return await Promise.race([operation,deadline]);}catch(error){if(error instanceof PublicAnimalsSourceError)throw error;throw unavailable();}finally{clearTimeout(timer);controller.abort();dispose();}
 }
}
