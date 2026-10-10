import 'server-only';
import {loadConfig,type CmsConfig} from './config';
import {selectSourceCookie} from './source-session';
import {CmsSourceError} from './wordpress-source';
import {ContentPreviewSource} from './content-preview-source';
import {previewInput,previewOwnerId} from './content-preview-value';
import {CMS_PREVIEW_MAX_JSON_BYTES,type CmsPreviewInput} from '@/contracts/cms-preview';
const HEADERS={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'};
const invalid=()=>new CmsSourceError('INVALID_REQUEST',400);
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
type Dependencies={config?:()=>CmsConfig;sourceFactory?:(origin:string)=>Pick<ContentPreviewSource,'preview'>};
function cancel(target:{cancel():Promise<unknown>}|null|undefined){try{if(target)void target.cancel().catch(()=>{});}catch{/* No producer-controlled cleanup wait. */}}
async function body(request:Request,signal:AbortSignal):Promise<CmsPreviewInput>{
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')??''))throw invalid();
 const length=request.headers.get('content-length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>CMS_PREVIEW_MAX_JSON_BYTES))throw invalid();
 const reader=request.body?.getReader();if(!reader)throw invalid();
 const cleanup=()=>{cancel(reader);try{reader.releaseLock();}catch{/* A stalled read cannot delay the HTTP result. */}};
 signal.addEventListener('abort',cleanup,{once:true});
 try{
  if(signal.aborted)throw unavailable();const chunks:Uint8Array[]=[];let size=0;
  for(;;){const next=await reader.read();if(signal.aborted)throw unavailable();if(next.done)break;if(!(next.value instanceof Uint8Array))throw invalid();size+=next.value.byteLength;if(size>CMS_PREVIEW_MAX_JSON_BYTES||(length!==null&&size>Number(length)))throw invalid();chunks.push(next.value);}
  if(length!==null&&size!==Number(length))throw invalid();const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
  let text:string,value:unknown;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);value=JSON.parse(text);}catch{throw invalid();}
  const keys:string[]=[];for(let i=0;i<text.length;i++){
   if(text[i]!=='"')continue;const start=i++;for(;i<text.length;i++){if(text[i]==='\\'){i++;continue;}if(text[i]==='"')break;}
   let next=i+1;while(next<text.length&&/[\t\r\n ]/.test(text[next]!))next++;
   if(text[next]===':')keys.push(JSON.parse(text.slice(start,i+1)) as string);
  }
  if(keys.length!==4||new Set(keys).size!==4)throw invalid();return previewInput(value);
 }finally{signal.removeEventListener('abort',cleanup);cleanup();}
}
export function contentPreviewMethodNotAllowed(head=false):Response{
 const response=Response.json({error:{code:'INVALID_REQUEST',message:'POST 요청이 필요합니다.'}},{status:405,headers:{...HEADERS,Allow:'POST'}});
 return head?new Response(null,{status:405,headers:response.headers}):response;
}
export function createContentPreviewHandler(deps:Dependencies={}){
 return async(request:Request,id:string):Promise<Response>=>{
  if(request.method!=='POST')return contentPreviewMethodNotAllowed(request.method==='HEAD');
  let timer:ReturnType<typeof setTimeout>|undefined,controller:AbortController|undefined,signal:AbortSignal|undefined,abort:(()=>void)|undefined;
  try{
   const cookie=selectSourceCookie(request.headers.get('Cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
   const config=(deps.config??loadConfig)();
   if(request.headers.get('Origin')!==config.publicOrigin||request.headers.get('Sec-Fetch-Site')==='cross-site')throw new CmsSourceError('FORBIDDEN',403);
   const url=new URL(request.url);if(!previewOwnerId(id)||url.search||!['/api/cms/content/'+encodeURIComponent(id)+'/preview','/api/cms/content/'+id+'/preview'].includes(url.pathname))throw invalid();
   controller=new AbortController();signal=AbortSignal.any([request.signal,controller.signal]);const operationSignal=signal;
   let rejectAbort!:(error:unknown)=>void;const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
   abort=()=>rejectAbort(unavailable());if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
   timer=setTimeout(()=>controller!.abort(),5000);
   const operation=(async()=>{
    const input=await body(request,operationSignal);if(operationSignal.aborted)throw unavailable();
    const source=(deps.sourceFactory??(origin=>new ContentPreviewSource(origin)))(config.sourceOrigin);
    const result=await source.preview(cookie,id,input,operationSignal);if(operationSignal.aborted)throw unavailable();return Response.json(result,{headers:HEADERS});
   })();
   return await Promise.race([operation,aborted]);
  }catch(error){const safe=error instanceof CmsSourceError?error:unavailable();return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:HEADERS});}
  finally{clearTimeout(timer);if(signal&&abort)signal.removeEventListener('abort',abort);controller?.abort();}
 };
}
export const contentPreviewRequest=createContentPreviewHandler();
