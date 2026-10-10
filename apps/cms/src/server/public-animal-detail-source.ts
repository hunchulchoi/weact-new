import 'server-only';
import type {PublicAnimalDetail} from '@/contracts/public-animal-detail';
import {loadConfig} from './config';
import {publicAnimalDetailJson,publicAnimalDetailValue} from './public-animal-detail-value';
import {publicContentId} from './public-content-value';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
export const PUBLIC_ANIMAL_DETAIL_RESPONSE_LIMIT=20*1024*1024+64*1024;
export class PublicAnimalDetailSourceError extends Error{
 constructor(public readonly code:'INVALID_REQUEST'|'NOT_FOUND'|'CONFLICT'|'SOURCE_UNAVAILABLE',public readonly status:400|404|409|503){super('공개된 친구 정보를 확인할 수 없습니다.');this.name='PublicAnimalDetailSourceError';}
}
const unavailable=()=>new PublicAnimalDetailSourceError('SOURCE_UNAVAILABLE',503);
/** Existing public/native visibility only. No authenticated or list fallback. */
export class PublicAnimalDetailSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 async detail(id:string):Promise<PublicAnimalDetail>{
  if(!publicContentId(id))throw new PublicAnimalDetailSourceError('INVALID_REQUEST',400);
  const url=this.origin+'/wp-json/weact/v1/animals/'+id,controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,body:ReadableStream<Uint8Array>|null|undefined;
  const dispose=()=>{if(reader){const current=reader;reader=undefined;try{void current.cancel().catch(()=>{});}catch{/* Cleanup never replaces a safe result. */}try{current.releaseLock();}catch{/* Ignored reads remain bounded for the caller. */}}else if(body){const current=body;body=undefined;try{void current.cancel().catch(()=>{});}catch{/* Late and unacquired responses also release once without waiting. */}}};
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
  const read=async():Promise<{wire:unknown;detail:PublicAnimalDetail}>=>{
   const response=await this.fetcher(url,{method:'GET',headers:{Accept:'application/json'},credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});body=response.body;
   if(controller.signal.aborted){dispose();throw unavailable();}
   if([401,403,404].includes(response.status))throw new PublicAnimalDetailSourceError('NOT_FOUND',404);if([400,422].includes(response.status))throw new PublicAnimalDetailSourceError('INVALID_REQUEST',400);if(response.status===409)throw new PublicAnimalDetailSourceError('CONFLICT',409);
   if(response.status!==200||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')??''))throw unavailable();const length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>PUBLIC_ANIMAL_DETAIL_RESPONSE_LIMIT))throw unavailable();
   reader=body?.getReader();if(!reader)throw unavailable();body=undefined;let size=0;const chunks:Uint8Array[]=[];
   for(;;){const chunk=await reader.read();if(controller.signal.aborted)throw unavailable();if(chunk.done)break;if(!(chunk.value instanceof Uint8Array))throw unavailable();size+=chunk.value.byteLength;if(size>PUBLIC_ANIMAL_DETAIL_RESPONSE_LIMIT||(length!==null&&size>Number(length)))throw unavailable();chunks.push(chunk.value.slice());}
   if(length!==null&&size!==Number(length))throw unavailable();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const wire=publicAnimalDetailJson(bytes),detail=publicAnimalDetailValue(wire,id);dispose();return {wire,detail};
  };
  const operation=(async()=>{const first=await read(),current=await read();if(controller.signal.aborted)throw unavailable();if(JSON.stringify(first.wire)!==JSON.stringify(current.wire))throw new PublicAnimalDetailSourceError('CONFLICT',409);return current.detail;})();
  try{return await Promise.race([operation,deadline]);}catch(error){if(error instanceof PublicAnimalDetailSourceError)throw error;throw unavailable();}finally{clearTimeout(timer);controller.abort();dispose();}
 }
}
