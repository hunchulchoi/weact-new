import 'server-only';
import {CmsSourceError} from './wordpress-source';
export const CMS_REQUEST_BODY_MAX_BYTES=3*1024*1024;
export const CMS_REQUEST_BODY_TIMEOUT_MS=5000;
const invalid=()=>new CmsSourceError('INVALID_REQUEST',400);
function jsonValue(bytes:Uint8Array):unknown{
 const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),value:unknown=JSON.parse(text),stack:Set<string>[]=[];
 // Inspect decoded object keys, not string values. Each nested object has its own key set.
 for(let i=0;i<text.length;i++){
  if(text[i]==='{'){stack.push(new Set());continue;}if(text[i]==='}'){stack.pop();continue;}if(text[i]!=='"')continue;
  const start=i++;for(;i<text.length;i++){if(text[i]==='\\'){i++;continue;}if(text[i]==='"')break;}
  let next=i+1;while(/[ \t\r\n]/.test(text[next]??'!'))next++;if(text[next]!==':')continue;
  const key=JSON.parse(text.slice(start,i+1)) as string,current=stack.at(-1);if(!current||current.has(key))throw invalid();current.add(key);
 }
 return value;
}
/** One deadline for the body only. Authentication/upstream timeouts remain independent. */
export async function readCmsRequestBody(request:Request):Promise<unknown>{
 let reader:ReadableStreamDefaultReader<Uint8Array>|undefined,timer:ReturnType<typeof setTimeout>|undefined,rejectAbort:((error:unknown)=>void)|undefined;
 const abort=()=>rejectAbort?.(invalid());
 try{
  const length=request.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>CMS_REQUEST_BODY_MAX_BYTES))throw invalid();
  reader=request.body?.getReader();if(!reader)throw invalid();
  const deadline=new Promise<never>((_,reject)=>{rejectAbort=reject;timer=setTimeout(()=>reject(invalid()),CMS_REQUEST_BODY_TIMEOUT_MS);});
  request.signal.addEventListener('abort',abort,{once:true});if(request.signal.aborted)throw invalid();
  const chunks:Uint8Array[]=[];let size=0;
  for(;;){const part=await Promise.race([reader.read(),deadline]);if(request.signal.aborted)throw invalid();if(part.done)break;
   if(!(part.value instanceof Uint8Array))throw invalid();size+=part.value.byteLength;if(size>CMS_REQUEST_BODY_MAX_BYTES)throw invalid();chunks.push(part.value);
  }
  if(size===0||(length!==null&&Number(length)!==size))throw invalid();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return jsonValue(bytes);
 }catch{throw invalid();}
 finally{
  clearTimeout(timer);request.signal.removeEventListener('abort',abort);
  if(reader){try{void reader.cancel().catch(()=>{});}catch{/* An untrusted cleanup error cannot replace the fixed result. */}try{reader.releaseLock();}catch{/* Pending reads may keep a lock; never await their settlement. */}}
 }
}
