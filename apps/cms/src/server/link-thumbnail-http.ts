import 'server-only';
import {loadConfig,type CmsConfig} from './config';
import {selectSourceCookie} from './source-session';
import {WordPressSource,CmsSourceError} from './wordpress-source';
import {parseMediaUploadQuery,WordPressMediaUploadSource} from './media-upload-source';
import {normalizeLinkCard} from '@/lib/link-card';
import {linkMetadataService,LinkMetadataError} from './link-metadata-service';
import {linkThumbnailCache,LinkThumbnailError} from './link-thumbnail-cache';
import type {EditorDocument} from '@/contracts/cms';
import type {LinkThumbnailInput} from '@/contracts/link-thumbnail';
const HEADERS={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
type Dependencies={config?:()=>CmsConfig;sourceFactory?:(origin:string)=>Pick<WordPressSource,'authenticate'|'detail'>;
 metadata?:Pick<typeof linkMetadataService,'getThumbnailCandidate'>;images?:Pick<typeof linkThumbnailCache,'get'>;
 uploaderFactory?:(origin:string)=>Pick<WordPressMediaUploadSource,'upload'>};
function invalid():never {throw new CmsSourceError('INVALID_REQUEST',400);}
async function input(request:Request,signal:AbortSignal):Promise<LinkThumbnailInput>{
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type')??''))invalid();
 const reader=request.body?.getReader();if(!reader)invalid();const chunks:Uint8Array[]=[];let size=0;
 let rejectAbort!:(e:Error)=>void;const aborted=new Promise<never>((_,reject)=>rejectAbort=reject);
 const abort=()=>rejectAbort(new CmsSourceError('SOURCE_UNAVAILABLE',503));signal.addEventListener('abort',abort,{once:true});
 try{signal.throwIfAborted();for(;;){const r=await Promise.race([reader.read(),aborted]);if(r.done)break;if(!(r.value instanceof Uint8Array))invalid();size+=r.value.byteLength;if(size>8192)invalid();chunks.push(r.value);}}
 finally{signal.removeEventListener('abort',abort);void reader.cancel().catch(()=>{});reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 let raw:string,row:Record<string,unknown>;try{raw=new TextDecoder('utf-8',{fatal:true}).decode(bytes);row=JSON.parse(raw);}catch{invalid();}
 const keys=['resource','id','version','url','mutationId'];
 if(!row! || typeof row!=='object' || Array.isArray(row) || Object.keys(row).length!==5 || Object.keys(row).some(k=>!keys.includes(k)) || keys.some(k=>typeof row[k]!=='string'))invalid();
 const encoded=[...raw!.matchAll(/("(?:[^"\\]|\\.)*")\s*:/g)].map(m=>JSON.parse(m[1]!) as string);
 if(encoded.length!==5 || new Set(encoded).size!==5)invalid();
 const upload=parseMediaUploadQuery(new URLSearchParams(keys.filter(k=>k!=='url').map(k=>[k,row[k] as string])));
 const card=normalizeLinkCard(row.url as string,'링크');if(!card || card.url!==row.url)invalid();
 return {...upload,url:card.url};
}
function authorize(doc:EditorDocument,query:LinkThumbnailInput):void {
 if(doc.id!==query.id || doc.resource!==query.resource || doc.operations.view!==true || doc.operations.edit!==true || doc.compatibility.editable!==true)throw new CmsSourceError('FORBIDDEN',403);
 if(doc.version!==query.version)throw new CmsSourceError('CONFLICT',409);
}
export function createLinkThumbnailHandler(deps:Dependencies={}){
 return async(request:Request):Promise<Response>=>{
  try{
   const cookie=selectSourceCookie(request.headers.get('Cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
   const config=(deps.config??loadConfig)();
   if(request.headers.get('Origin')!==config.publicOrigin || request.headers.get('Sec-Fetch-Site')==='cross-site')throw new CmsSourceError('FORBIDDEN',403);
   if(!config.writesEnabled)throw new CmsSourceError('WRITE_DISABLED',503);
   const url=new URL(request.url);if(url.pathname!=='/api/cms/link-thumbnail' || url.search || request.method!=='POST')invalid();
   const query=await input(request,AbortSignal.any([request.signal,AbortSignal.timeout(5000)]));
   const signal=AbortSignal.any([request.signal,AbortSignal.timeout(60000)]);signal.throwIfAborted();
   const source=(deps.sourceFactory??(origin=>new WordPressSource(origin)))(config.sourceOrigin);
   const session=await source.authenticate(cookie);authorize(await source.detail(session,query.resource,query.id),query);
   const identity={actorId:session.actorId,resource:query.resource,id:query.id,version:query.version,url:query.url};
   const candidate=await (deps.metadata??linkMetadataService).getThumbnailCandidate(identity,signal);signal.throwIfAborted();
   const bytes=candidate===null?null:await (deps.images??linkThumbnailCache).get({...identity,url:candidate},signal);
   signal.throwIfAborted();const fresh=await source.authenticate(cookie);if(fresh.actorId!==session.actorId)throw new CmsSourceError('FORBIDDEN',403);
   authorize(await source.detail(fresh,query.resource,query.id),query);signal.throwIfAborted();
   if(bytes===null)return Response.json({upload:null},{headers:HEADERS});
   const upload=await (deps.uploaderFactory??(origin=>new WordPressMediaUploadSource(origin)))(config.sourceOrigin).upload(
    {resource:query.resource,id:query.id,version:query.version,mutationId:query.mutationId},fresh,bytes,'image/webp',signal);
   signal.throwIfAborted();const final=await source.authenticate(cookie);if(final.actorId!==session.actorId)throw new CmsSourceError('FORBIDDEN',403);
   authorize(await source.detail(final,query.resource,query.id),query);signal.throwIfAborted();
   return Response.json({upload},{headers:HEADERS});
  }catch(error){
   const safe=error instanceof CmsSourceError || error instanceof LinkMetadataError || error instanceof LinkThumbnailError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);
   return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:HEADERS});
  }
 };
}
export const linkThumbnailRequest=createLinkThumbnailHandler();
export function linkThumbnailMethodNotAllowed(head=false):Response {
 const response=Response.json({error:{code:'INVALID_REQUEST',message:'POST 요청이 필요합니다.'}},{status:405,headers:{...HEADERS,Allow:'POST'}});
 return head?new Response(null,{status:405,headers:response.headers}):response;
}
