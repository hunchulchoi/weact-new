import 'server-only';
import {createHash} from 'node:crypto';
import {ContentPreviewMediaSource} from './content-preview-media-source';
import {loadConfig,type CmsConfig} from './config';
import {selectSourceCookie} from './source-session';
import {resourceId} from './source-contract';
import {previewOwnerId} from './content-preview-value';
import {CmsSourceError} from './wordpress-source';
import {CMS_PREVIEW_MEDIA_MAX_BYTES,type CmsPreviewMediaInput} from '@/contracts/cms-preview-media';

const HEADERS={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'};
const invalid=()=>new CmsSourceError('INVALID_REQUEST',400);
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
type Dependencies={config?:()=>CmsConfig;sourceFactory?:(origin:string)=>Pick<ContentPreviewMediaSource,'read'>};
function positive(value:string|null):number{
 if(value===null||!/^[1-9][0-9]{0,15}$/.test(value)||!Number.isSafeInteger(Number(value)))throw invalid();
 return Number(value);
}
function identity(request:Request,id:string):CmsPreviewMediaInput{
 const url=new URL(request.url);
 if(!previewOwnerId(id)||!['/api/cms/content/'+encodeURIComponent(id)+'/preview-photo','/api/cms/content/'+id+'/preview-photo'].includes(url.pathname)||url.search.length>2048)throw invalid();
 try{decodeURIComponent(url.search.slice(1).replace(/\+/g,' '));}catch{throw invalid();}
 const fields=['resource','documentVersion','attachment','uuid','assetVersion','sha'];
 const seen=new Set<string>();
 for(const key of url.searchParams.keys()){if(!fields.includes(key)||seen.has(key))throw invalid();seen.add(key);}
 if(seen.size!==fields.length)throw invalid();
 const p=url.searchParams,documentVersion=p.get('documentVersion')!,uuid=p.get('uuid')!,sha=p.get('sha')!;
 if(!/^sha256:[a-f0-9]{64}$/.test(documentVersion)||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(uuid)||!/^[a-f0-9]{64}$/.test(sha))throw invalid();
 let resource:string;try{resource=resourceId(p.get('resource'));}catch{throw invalid();}
 return {resource,id,documentVersion,attachment:positive(p.get('attachment')),uuid,assetVersion:positive(p.get('assetVersion')),sha};
}
export function contentPreviewMediaMethodNotAllowed(head=false):Response{
 const response=Response.json({error:{code:'INVALID_REQUEST',message:'GET 요청이 필요합니다.'}},{status:405,headers:{...HEADERS,Allow:'GET'}});
 return head?new Response(null,{status:405,headers:response.headers}):response;
}
export function createContentPreviewMediaHandler(deps:Dependencies={}){
 return async(request:Request,id:string):Promise<Response>=>{
  if(request.method!=='GET')return contentPreviewMediaMethodNotAllowed(request.method==='HEAD');
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,signal:AbortSignal|undefined,abort:(()=>void)|undefined;
  try{
   const cookie=selectSourceCookie(request.headers.get('Cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
   const input=identity(request,id),config=(deps.config??loadConfig)();
   if((request.headers.has('Origin')&&request.headers.get('Origin')!==config.publicOrigin)||request.headers.get('Sec-Fetch-Site')==='cross-site')throw new CmsSourceError('FORBIDDEN',403);
   signal=AbortSignal.any([request.signal,controller.signal]);const operationSignal=signal;
   if(signal.aborted)throw unavailable();
   let reject!:(error:unknown)=>void;const aborted=new Promise<never>((_,fail)=>{reject=fail;});
   abort=()=>reject(unavailable());signal.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>controller.abort(),5000);
   const operation=(async()=>{
    const source=(deps.sourceFactory??(origin=>new ContentPreviewMediaSource(origin)))(config.sourceOrigin);
    const result=await source.read(cookie,input,operationSignal);if(operationSignal.aborted)throw unavailable();
    if(!result||Reflect.ownKeys(result).length!==4||!['bytes','mime','width','height'].every(key=>Object.hasOwn(result,key))||!(result.bytes instanceof Uint8Array)||result.mime!=='image/webp'||result.bytes.length<20||result.bytes.length>CMS_PREVIEW_MEDIA_MAX_BYTES||!Number.isSafeInteger(result.width)||result.width<1||result.width>960||!Number.isSafeInteger(result.height)||result.height<1||result.height>16384||result.width*result.height>40000000||createHash('sha256').update(result.bytes).digest('hex')!==input.sha)throw unavailable();
    const bytes=Buffer.from(result.bytes);if(bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP'||bytes.readUInt32LE(4)+8!==bytes.length)throw unavailable();
    return new Response(Uint8Array.from(result.bytes).buffer,{headers:{...HEADERS,'Content-Type':'image/webp','Content-Length':String(result.bytes.length),'X-Weact-Image-Width':String(result.width),'X-Weact-Image-Height':String(result.height)}});
   })();
   return await Promise.race([operation,aborted]);
  }catch(error){const safe=error instanceof CmsSourceError?error:unavailable();return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:HEADERS});}
  finally{clearTimeout(timer);if(signal&&abort)signal.removeEventListener('abort',abort);controller.abort();}
 };
}
export const contentPreviewMediaRequest=createContentPreviewMediaHandler();
