import 'server-only';
import {animalNameJson} from './animal-name-json';
const handled=new WeakSet<ReadableStream>();
export function cancelAnimalStateBody(body:ReadableStream|null|undefined):void{
 if(!body||handled.has(body))return;handled.add(body);
 try{void body.cancel().catch(()=>{});}catch{/* Cleanup must never expose private errors or wait. */}
}
/** Both payload and receipts share the existing duplicate/integer/UTF8 JSON grammar. */
export async function readAnimalStateJson(message:Request|Response,signal:AbortSignal,maxBytes:number):Promise<unknown>{
 const invalid=()=>new Error('Invalid animal state JSON');
 if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(message.headers.get('Content-Type')??''))throw invalid();
 const encoding=message.headers.get('Content-Encoding')?.trim().toLowerCase();
 if(encoding&&!['identity','gzip','br','deflate'].includes(encoding))throw invalid();
 // Requests are raw input, never transparently decompressed native receipts.
 if(message instanceof Request&&encoding&&encoding!=='identity')throw invalid();
 const length=message.headers.get('Content-Length');
 if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>maxBytes))throw invalid();
 if(signal.aborted||!message.body)throw invalid();
 const reader=message.body.getReader();handled.add(message.body);
 let rejectAbort!:(error:Error)=>void;
 const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
 const abort=()=>rejectAbort(invalid());signal.addEventListener('abort',abort,{once:true});
 const chunks:Uint8Array[]=[];let size=0;
 try{
  for(;;){if(signal.aborted)throw invalid();const part=await Promise.race([reader.read(),aborted]);if(signal.aborted)throw invalid();if(part.done)break;size+=part.value.byteLength;if(size>maxBytes)throw invalid();if((!encoding||encoding==='identity')&&length!==null&&size>Number(length))throw invalid();chunks.push(part.value.slice());}
  if((!encoding||encoding==='identity')&&length!==null&&size!==Number(length))throw invalid();
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return animalNameJson(bytes);
 }finally{
  signal.removeEventListener('abort',abort);
  try{void reader.cancel().catch(()=>{});}catch{/* Nonblocking hostile-reader cleanup. */}
  try{reader.releaseLock();}catch{/* Pending read release can fail after abort. */}
 }
}
