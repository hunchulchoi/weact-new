import type {LinkMetadataInput,LinkMetadataResult} from '@/contracts/link-metadata';
import {normalizeLinkCard} from './link-card';
import {EditorRequestError} from './editor/request-error';
const RESOURCES=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
const FIELDS=['url','title','description','source','provider','videoId','fetchedAt'];
function record(value:unknown):value is Record<string,unknown>{return !!value && typeof value==='object' && !Array.isArray(value) && Object.getPrototypeOf(value)===Object.prototype;}
function exact(value:Record<string,unknown>,fields:string[]):boolean {return Object.keys(value).length===fields.length && Object.keys(value).every(key=>fields.includes(key));}
function plain(value:unknown,max:number):boolean {
 if(value===null)return true;
 return typeof value==='string' && !!value && value.length<=max && value.isWellFormed() && value.normalize('NFC')===value && value.trim().replace(/\s+/gu,' ')===value && !/[\p{Cc}\p{Bidi_Control}\ufffd<>]/u.test(value) && !/\[(?:\/?[a-z][\w-]*)(?:\s|\])/i.test(value);
}
function result(value:unknown):LinkMetadataResult {
 if(!record(value) || !exact(value,FIELDS))throw new Error();
 const identity=typeof value.url==='string'?normalizeLinkCard(value.url,'링크'):null;
 if(!identity || identity.url!==value.url || identity.source!==value.source || identity.provider!==value.provider || identity.videoId!==value.videoId || !plain(value.title,300) || !plain(value.description,500) || typeof value.fetchedAt!=='string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.fetchedAt) || new Date(value.fetchedAt).toISOString()!==value.fetchedAt)throw new Error();
 return {url:identity.url,title:value.title as string|null,description:value.description as string|null,source:identity.source,provider:identity.provider,videoId:identity.videoId,fetchedAt:value.fetchedAt};
}
function inputValue(input:LinkMetadataInput):LinkMetadataInput {
 const card=record(input) && typeof input.url==='string'?normalizeLinkCard(input.url,'링크'):null;
 if(!record(input) || !exact(input,['resource','id','version','url']) || !RESOURCES.includes(input.resource) || typeof input.id!=='string' || !/^wp:[1-9][0-9]{0,14}$/.test(input.id) || typeof input.version!=='string' || !/^sha256:[a-f0-9]{64}$/.test(input.version) || !card || card.url!==input.url)throw new EditorRequestError('INVALID_REQUEST');
 return {resource:input.resource,id:input.id,version:input.version,url:card.url};
}
async function wait<T>(operation:Promise<T>,signal:AbortSignal):Promise<T>{
 let rejectAbort!:(error:Error)=>void;const cancelled=new Promise<never>((_,reject)=>rejectAbort=reject);
 const abort=()=>rejectAbort(new Error());signal.addEventListener('abort',abort,{once:true});
 try{if(signal.aborted)throw new Error();return await Promise.race([operation,cancelled]);}finally{signal.removeEventListener('abort',abort);}
}
export async function readLinkResponseJson(response:Response,signal:AbortSignal,maximum=8192):Promise<unknown>{
 if(response.redirected || !/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')??''))throw new Error();
 const length=response.headers.get('Content-Length');if(length!==null && (!/^(?:0|[1-9][0-9]*)$/.test(length) || Number(length)>maximum))throw new Error();
 const reader=response.body?.getReader();if(!reader)throw new Error();const chunks:Uint8Array[]=[];let size=0;
 try{for(;;){const next=await wait(reader.read(),signal);if(next.done)break;size+=next.value.byteLength;if(size>maximum)throw new Error();chunks.push(next.value);}}
 finally{void reader.cancel().catch(()=>{});reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);const value:unknown=JSON.parse(text);
 const stack:Set<string>[]=[];for(let i=0;i<text.length;i++){
  if(text[i]==='{'){stack.push(new Set());continue;}if(text[i]==='}'){stack.pop();continue;}
  if(text[i]!=='\"')continue;const start=i++;for(;i<text.length;i++){if(text[i]==='\\'){i++;continue;}if(text[i]==='\"')break;}
  let next=i+1;while(next<text.length && /\s/.test(text[next]!))next++;if(text[next]!==':')continue;
  const key=JSON.parse(text.slice(start,i+1)) as string,current=stack.at(-1);if(!current || current.has(key))throw new Error();current.add(key);
 }
 return value;
}
const CODES:Record<number,string[]>={400:['INVALID_REQUEST'],401:['AUTH_REQUIRED'],403:['FORBIDDEN'],404:['NOT_FOUND'],409:['CONFLICT'],422:['UNSUPPORTED_CONTENT'],429:['RATE_LIMITED'],503:['SOURCE_UNAVAILABLE','WRITE_DISABLED']};
/** This client never stores remote HTML, follows redirects or exposes remote error messages. */
export async function requestLinkMetadata(input:LinkMetadataInput,signal:AbortSignal):Promise<LinkMetadataResult>{
 let payload:LinkMetadataInput;try{payload=inputValue(input);}catch{throw new EditorRequestError('INVALID_REQUEST');}
 const combined=AbortSignal.any([signal,AbortSignal.timeout(20000)]);
 try{
  combined.throwIfAborted();
  const response=await wait(fetch('/api/cms/link-metadata',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:combined,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),combined);
  const value=await readLinkResponseJson(response,combined);combined.throwIfAborted();
  if(response.status!==200){const code=record(value) && record(value.error) && typeof value.error.code==='string'?value.error.code:'';throw new EditorRequestError(CODES[response.status]?.includes(code)?code:'SOURCE_UNAVAILABLE');}
  return result(value);
 }catch(error){if(error instanceof EditorRequestError)throw error;throw new EditorRequestError('SOURCE_UNAVAILABLE');}
}
