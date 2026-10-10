import 'server-only';
import type {PublicContent} from '@/contracts/public-content';
import {loadConfig} from './config';
import {publicContentId,publicContentJson,publicContentValue} from './public-content-value';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
/** A bounded WordPress JSON escaping allowance, separate from text field limits. */
export const PUBLIC_CONTENT_RESPONSE_LIMIT=6*1024*1024+64*1024;
export class PublicContentSourceError extends Error{
 constructor(public readonly code:'SOURCE_UNAVAILABLE'|'NOT_FOUND'|'INVALID_REQUEST'|'CONFLICT',public readonly status:400|404|409|503){super(code==='NOT_FOUND'?'자료를 찾을 수 없습니다.':code==='INVALID_REQUEST'?'요청 형식을 확인해 주세요.':code==='CONFLICT'?'자료가 변경되었습니다. 다시 불러와 주세요.':'자료를 불러올 수 없습니다. 다시 시도해 주세요.');this.name='PublicContentSourceError';}
}
const unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
/** Anonymous read-only source. Constructor origins pass the existing server allowlist. */
export class PublicContentSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 async detail(publicId:string):Promise<PublicContent>{
  if(!publicContentId(publicId))throw new PublicContentSourceError('INVALID_REQUEST',400);
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,body:ReadableStream<Uint8Array>|null|undefined;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
  const dispose=()=>{if(reader){const current=reader;reader=undefined;try{void current.cancel().catch(()=>{});}catch{/* Cleanup cannot replace a safe response. */}try{current.releaseLock();}catch{/* A pending stream read cannot extend the caller deadline. */}}else if(body){const current=body;body=undefined;try{void current.cancel().catch(()=>{});}catch{/* Unacquired response cleanup must also remain nonblocking. */}}};
  const request=async():Promise<PublicContent>=>{
   const response=await this.fetcher(this.origin+'/wp-json/weact/v1/public-cms/contents/'+publicId,{method:'GET',headers:{Accept:'application/json'},credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});
   body=response.body;
   if(controller.signal.aborted){dispose();throw unavailable();}
   if([401,403,404].includes(response.status))throw new PublicContentSourceError('NOT_FOUND',404);
   if(response.status===400)throw new PublicContentSourceError('INVALID_REQUEST',400);
   if(response.status===409)throw new PublicContentSourceError('CONFLICT',409);
   if(response.status!==200||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')??''))throw unavailable();
   const length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>PUBLIC_CONTENT_RESPONSE_LIMIT))throw unavailable();
   reader=body?.getReader();if(!reader)throw unavailable();body=undefined;let size=0;const chunks:Uint8Array[]=[];
   for(;;){const chunk=await reader.read();if(controller.signal.aborted)throw unavailable();if(chunk.done)break;if(!(chunk.value instanceof Uint8Array))throw unavailable();size+=chunk.value.byteLength;if(size>PUBLIC_CONTENT_RESPONSE_LIMIT)throw unavailable();chunks.push(chunk.value);}
   if(length!==null&&size!==Number(length))throw unavailable();
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   const value=publicContentValue(publicContentJson(bytes),publicId);dispose();return value;
  };
  const operation=(async()=>{const first=await request(),current=await request();if(controller.signal.aborted)throw unavailable();if(JSON.stringify(first)!==JSON.stringify(current))throw new PublicContentSourceError('CONFLICT',409);return current;})();
  try{return await Promise.race([operation,deadline]);}catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}
  finally{clearTimeout(timer);controller.abort();dispose();}
 }
}
