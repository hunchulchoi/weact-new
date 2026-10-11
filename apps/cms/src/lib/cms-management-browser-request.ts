import type {ClientAccountChangeInput} from '@/contracts/client-account-change';
import type {ClientPermissionChangeInput} from '@/contracts/client-permission-change';
import {EditorRequestError} from '@/lib/editor/request-error';
const PATHS=['/api/cms/client-accounts','/api/cms/client-accounts/change','/api/cms/client-permissions','/api/cms/client-permissions/change'] as const;
type ManagementPath=typeof PATHS[number];
const READ_LIMIT=4*1024*1024,RECEIPT_LIMIT=65536;
function unavailable():never{throw new EditorRequestError('SOURCE_UNAVAILABLE');}
function cancel(body:ReadableStream<Uint8Array>|null,seen:WeakSet<object>){if(!body||seen.has(body))return;seen.add(body);try{void Promise.resolve(body.cancel()).catch(()=>{});}catch{}}
/** One bounded browser request. No private source origin, cookie or nonce is accepted. */
export async function managementBrowserRequest(path:ManagementPath,input:ClientAccountChangeInput|ClientPermissionChangeInput|undefined,signal:AbortSignal):Promise<unknown>{
 if(!PATHS.includes(path)||path.endsWith('/change')!==!!input)throw new EditorRequestError('INVALID_REQUEST');
 const limit=input?RECEIPT_LIMIT:READ_LIMIT;
 const controller=new AbortController(),seen=new WeakSet<object>();
 let reader:ReadableStreamDefaultReader<Uint8Array>|undefined,response:Response|undefined,closed=false;
 let rejectAbort!:(error:EditorRequestError)=>void;
 const interrupted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
 void interrupted.catch(()=>{});
 const abort=()=>{controller.abort();rejectAbort(new EditorRequestError('SOURCE_UNAVAILABLE'));};
 signal.addEventListener('abort',abort,{once:true});
 const timer=setTimeout(abort,5000);
 if(signal.aborted)abort();
 try{
  if(controller.signal.aborted)unavailable();
  const fetching=Promise.resolve(fetch(path,{method:input?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',...(input?{headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{}),signal:controller.signal}));
  // An ignored abort can resolve after this caller has already finished. Never acquire its reader.
  void fetching.then(value=>{if(closed||controller.signal.aborted)cancel(value.body,seen);},()=>{});
  response=await Promise.race([fetching,interrupted]);
  if(controller.signal.aborted)unavailable();
  if(response.redirected)unavailable();
  if(response.status!==200){
   const code=response.status===401?'AUTH_REQUIRED':response.status===403?'FORBIDDEN':response.status===409?'CONFLICT':response.status===400?'INVALID_REQUEST':response.status===422?'VALIDATION_FAILED':'SOURCE_UNAVAILABLE';
   throw new EditorRequestError(code);
  }
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('Content-Type')??''))unavailable();
  const encoding=response.headers.get('Content-Encoding'),compressed=encoding!==null&&encoding!=='identity';if(encoding!==null&&!['identity','gzip','br','deflate'].includes(encoding))unavailable();
  const length=response.headers.get('Content-Length');if(length!==null&&(!/^(0|[1-9][0-9]*)$/.test(length)||Number(length)>limit))unavailable();
  if(!response.body)unavailable();reader=response.body.getReader();
  const chunks:Uint8Array[]=[];let size=0;
  while(true){
   const part=await Promise.race([reader.read(),interrupted]);if(controller.signal.aborted)unavailable();
   if(part.done)break;if(!ArrayBuffer.isView(part.value)||Object.prototype.toString.call(part.value)!=='[object Uint8Array]')unavailable();
   size+=part.value.byteLength;if(size>limit)unavailable();chunks.push(part.value.slice());
  }
  if(size===0||!compressed&&length!==null&&Number(length)!==size)unavailable();
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  if(bytes[0]===239&&bytes[1]===187&&bytes[2]===191)unavailable();
  const value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
  if(controller.signal.aborted)unavailable();return value;
 }catch(error){if(error instanceof EditorRequestError)throw error;return unavailable();}
 finally{
  closed=true;clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort();
  if(reader){if(response?.body)seen.add(response.body);try{void Promise.resolve(reader.cancel()).catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
  else if(response)cancel(response.body,seen);
 }
}
