import {clientAccountsValue} from '@/contracts/client-account-values';
import type {ClientAccountPage} from '@/contracts/client-accounts';
import type {ClientAccountChangeInput} from '@/contracts/client-account-change';
import type {ClientAccountMutationResult} from '@/contracts/client-account-mutation';
import {EditorRequestError} from '@/lib/editor/request-error';
const READ_LIMIT=4*1024*1024,RECEIPT_LIMIT=65536;
function unavailable():never{throw new EditorRequestError('SOURCE_UNAVAILABLE');}
function cancel(body:ReadableStream<Uint8Array>|null,seen:WeakSet<object>){if(!body||seen.has(body))return;seen.add(body);try{void Promise.resolve(body.cancel()).catch(()=>{});}catch{}}
/** One bounded browser request. No private source origin, cookie or nonce is accepted. */
async function request(path:'/api/cms/client-accounts'|'/api/cms/client-accounts/change',input:ClientAccountChangeInput|undefined,signal:AbortSignal):Promise<unknown>{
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

export async function clientAccountBrowserRead(signal:AbortSignal):Promise<ClientAccountPage>{
 const value=await request('/api/cms/client-accounts',undefined,signal);
 const actor=(value as {actor?:{id?:number}})?.actor?.id;
 try{return clientAccountsValue(value,actor!);}catch{return unavailable();}
}
export async function clientAccountBrowserChange(page:ClientAccountPage,input:ClientAccountChangeInput,signal:AbortSignal):Promise<ClientAccountMutationResult>{
 const before=clientAccountsValue(page,page.actor.id);
 if(input.version!==before.version)throw new EditorRequestError('CONFLICT');
 if(!before.delegation[input.operation])throw new EditorRequestError('FORBIDDEN');
 const target=input.operation==='delete'?before.clients.find(row=>row.id===input.targetId):undefined;
 if(input.operation==='delete'&&(!target||target.disabled||target.protectedReasons.length||target.id===before.actor.id))throw new EditorRequestError('FORBIDDEN');
 const v=await request('/api/cms/client-accounts/change',input,signal) as Record<string,unknown>;
 if(!v||typeof v!=='object'||Array.isArray(v)||Reflect.ownKeys(v).length!==6||!['actorId','operation','targetId','version','mutationId','replayed'].every(k=>Object.hasOwn(v,k))||v.actorId!==before.actor.id||v.operation!==input.operation||!Number.isSafeInteger(v.targetId)||(v.targetId as number)<1||v.targetId===before.actor.id||typeof v.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(v.version)||v.version===before.version||v.mutationId!==input.mutationId||typeof v.replayed!=='boolean'||(input.operation==='delete'?v.targetId!==input.targetId:before.clients.some(row=>row.id===v.targetId)))return unavailable();
 return {actorId:before.actor.id,operation:input.operation,targetId:v.targetId as number,version:v.version,mutationId:input.mutationId,replayed:v.replayed};
}
