import type {CmsMediaUploadQuery} from '@/contracts/media-upload';

const MAX_RESPONSE=64*1024;
// The source upload has a 60s budget. Include bootstrap/response overhead without an unbounded UI wait.
const DEADLINE=65000;
const unavailable=()=>new Error('Upload response unavailable');
export class PendingUploadTimeout extends Error {constructor(){super('Upload result unavailable');}}
/** Fixed upload endpoint only. This receipt may still have committed when the client times out. */
export async function requestPendingMediaUpload(query:CmsMediaUploadQuery,file:File,incoming:AbortSignal):Promise<{ok:boolean;status:number;body:unknown}>{
 const controller=new AbortController();
 const abort=()=>controller.abort();
 incoming.addEventListener('abort',abort,{once:true});
 if(incoming.aborted)abort();
 let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,timedOut=false;
 let rejectDeadline!:(error:Error)=>void;
 const deadline=new Promise<never>((_resolve,reject)=>{rejectDeadline=reject;});
 const timer=setTimeout(()=>{timedOut=true;controller.abort();rejectDeadline(unavailable());},DEADLINE);
 const current=()=>{if(timedOut || controller.signal.aborted)throw unavailable();};
 const operation=(async()=>{
  current();
  response=await fetch('/api/cms/media-upload?'+new URLSearchParams(query),{
   method:'POST',headers:{'Content-Type':file.type},body:file,cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal,
  });
  if(timedOut || controller.signal.aborted){if(response.body && !response.body.locked)void response.body.cancel().catch(()=>{});throw unavailable();}
  current();
  // A fixed same-origin status is sufficient to revoke local selection; never trust or expose its body.
  if(response.status===401 || response.status===403)return {ok:false,status:response.status,body:null};
  if(response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json' || !response.body)throw unavailable();
  const length=response.headers.get('content-length');
  if(length!==null && (!/^(0|[1-9][0-9]*)$/.test(length) || Number(length)>MAX_RESPONSE))throw unavailable();
  const encoding=response.headers.get('content-encoding');
  const compressed=encoding!==null && encoding.trim().toLowerCase()!=='identity';
  reader=response.body.getReader();
  let size=0;const chunks:Uint8Array[]=[];
  for(;;){
   const chunk=await reader.read();current();
   if(chunk.done)break;
   if(Object.prototype.toString.call(chunk.value)!=='[object Uint8Array]' || size+chunk.value.byteLength>MAX_RESPONSE)throw unavailable();
   size+=chunk.value.byteLength;chunks.push(chunk.value.slice());
  }
  // Fetch exposes decoded bytes, while a compressed response may retain its wire Content-Length.
  if(!compressed && length!==null && size!==Number(length))throw unavailable();
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  const body:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  current();return {ok:response.ok,status:response.status,body};
 })();
 try{return await Promise.race([operation,deadline]);}
 catch{throw timedOut?new PendingUploadTimeout():unavailable();}
 finally{
  clearTimeout(timer);incoming.removeEventListener('abort',abort);
  // Untrusted cancel promises cannot delay recovery. Ignore late fetch/body success.
  if(reader){void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{}}
  else if(response?.body && !response.body.locked)void response.body.cancel().catch(()=>{});
  void operation.catch(()=>{});
 }
}
