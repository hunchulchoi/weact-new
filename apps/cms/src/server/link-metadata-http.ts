import 'server-only';
import {loadConfig,type CmsConfig} from './config';
import {selectSourceCookie} from './source-session';
import {WordPressSource,CmsSourceError,type ValidatedSourceSession} from './wordpress-source';
import {resourceId} from './source-contract';
import {normalizeLinkCard} from '@/lib/link-card';
import {linkMetadataService,LinkMetadataError,type LinkMetadataService} from './link-metadata-service';
import type {EditorDocument} from '@/contracts/cms';
const HEADERS={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
type Input={resource:string;id:string;version:string;url:string};
type Source=Pick<WordPressSource,'authenticate'|'detail'>;
type Dependencies={config?:()=>CmsConfig;sourceFactory?:(origin:string)=>Source;service?:Pick<LinkMetadataService,'get'>};
function invalid():never{throw new CmsSourceError('INVALID_REQUEST',400);}
async function body(request:Request):Promise<Input>{
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')??''))invalid();
  const reader=request.body?.getReader();if(!reader)invalid();const chunks:Uint8Array[]=[];let size=0;
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(5000)]);
  let rejectAbort!:(reason:unknown)=>void;const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
  const abort=()=>rejectAbort(new CmsSourceError('SOURCE_UNAVAILABLE',503));signal.addEventListener('abort',abort,{once:true});
  try{signal.throwIfAborted();for(;;){const r=await Promise.race([reader.read(),aborted]);if(r.done)break;size+=r.value.byteLength;if(size>8192)invalid();chunks.push(r.value);}}
  finally{signal.removeEventListener('abort',abort);void reader.cancel().catch(()=>{});reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  let text:string,value:unknown;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);value=JSON.parse(text);}catch{invalid();}
  if(!value || typeof value!=='object' || Array.isArray(value))invalid();
  const row=value as Record<string,unknown>,keys=['resource','id','version','url'];
  if(Object.keys(row).length!==4 || Object.keys(row).some(key=>!keys.includes(key)) || keys.some(key=>typeof row[key]!=='string'))invalid();
  // Detect repeated JSON keys before JSON.parse can silently collapse them. All values are strings.
  const encodedKeys:string[]=[];for(let i=0;i<text!.length;i++){
    if(text![i]!=='"')continue;const start=i++;for(;i<text!.length;i++){if(text![i]==='\\'){i++;continue;}if(text![i]==='"')break;}
    let next=i+1;while(/\s/.test(text![next]??'') && next<text!.length)next++;
    if(text![next]===':')encodedKeys.push(JSON.parse(text!.slice(start,i+1)) as string);
  }
  if(encodedKeys.length!==4 || new Set(encodedKeys).size!==4)invalid();
  try{resourceId(row.resource);}catch{invalid();}
  if(!/^wp:[1-9][0-9]{0,14}$/.test(row.id as string) || !Number.isSafeInteger(Number((row.id as string).slice(3))) || !/^sha256:[a-f0-9]{64}$/.test(row.version as string))invalid();
  const card=normalizeLinkCard(row.url as string,'링크');if(!card)invalid();
  return {resource:row.resource as string,id:row.id as string,version:row.version as string,url:card.url};
}
function authorized(document:EditorDocument,input:Input,ordinary=false):void{
  if(document.id!==input.id || document.resource!==input.resource || document.operations.view!==true || document.operations.edit!==true || document.compatibility.editable!==true)throw new CmsSourceError('FORBIDDEN',403);
  // The ordinary transport flag grants nothing: consume only the current native
  // object projection, and require the same attenuation again after lookup.
  if(ordinary && (document.editingScope!=='save-only' || (document.status!=='draft' && document.status!=='publish')))throw new CmsSourceError('FORBIDDEN',403);
  if(document.version!==input.version)throw new CmsSourceError('CONFLICT',409);
}
async function current<T>(signal:AbortSignal,operation:()=>Promise<T>):Promise<T>{
  const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
  if(signal.aborted)throw unavailable();
  let rejectAbort!:(error:CmsSourceError)=>void;
  const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
  const abort=()=>rejectAbort(unavailable());signal.addEventListener('abort',abort,{once:true});
  try{
    if(signal.aborted)throw unavailable();
    const result=await Promise.race([operation(),aborted]);
    if(signal.aborted)throw unavailable();
    return result;
  }finally{signal.removeEventListener('abort',abort);}
}
export function createLinkMetadataHandler(deps:Dependencies={}){
  return async(request:Request):Promise<Response>=>{
    try{
      const cookie=selectSourceCookie(request.headers.get('Cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
      const config=(deps.config??loadConfig)();
      if(request.headers.get('Origin')!==config.publicOrigin || request.headers.get('Sec-Fetch-Site')==='cross-site')throw new CmsSourceError('FORBIDDEN',403);
      const ordinary=!config.writesEnabled && config.contentWriteScope==='cms';
      if(!config.writesEnabled && !ordinary)throw new CmsSourceError('WRITE_DISABLED',503);
      const url=new URL(request.url);if(url.pathname!=='/api/cms/link-metadata' || url.search || request.method!=='POST')invalid();
      const input=await body(request);const signal=AbortSignal.any([request.signal,AbortSignal.timeout(15000)]);signal.throwIfAborted();
      const source=(deps.sourceFactory??(origin=>new WordPressSource(origin)))(config.sourceOrigin);
      const session=await current(signal,()=>source.authenticate(cookie));
      authorized(await current(signal,()=>source.detail(session,input.resource,input.id)),input,ordinary);
      const result=await current(signal,()=>(deps.service??linkMetadataService).get({...input,actorId:session.actorId},signal));
      signal.throwIfAborted();
      // A cached result grants no authority. Re-bootstrap the current cookie and reload canonical state.
      const fresh:ValidatedSourceSession=await current(signal,()=>source.authenticate(cookie));if(fresh.actorId!==session.actorId)throw new CmsSourceError('FORBIDDEN',403);
      authorized(await current(signal,()=>source.detail(fresh,input.resource,input.id)),input,ordinary);signal.throwIfAborted();
      return Response.json(result,{headers:HEADERS});
    }catch(error){
      const safe=error instanceof CmsSourceError || error instanceof LinkMetadataError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);
      return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:HEADERS});
    }
  };
}
export const linkMetadataRequest=createLinkMetadataHandler();
export function linkMetadataMethodNotAllowed(head=false):Response {
 const response=Response.json({error:{code:'INVALID_REQUEST',message:'POST 요청이 필요합니다.'}},{status:405,headers:{...HEADERS,Allow:'POST'}});
 return head?new Response(null,{status:405,headers:response.headers}):response;
}
