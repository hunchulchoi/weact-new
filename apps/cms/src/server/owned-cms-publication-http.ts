import {CmsPublicationServiceError} from '../application/owned-cms-publication-service';
import {CmsSessionError} from '../application/cms-session-resolver';
import {OWNED_DRAFT_RESOURCES,type OwnedDraftResource} from '../contracts/owned-cms-draft';
import type {OwnedPublicationRequest} from '../contracts/owned-cms-publication';
import {cmsSourceJson} from './cms-source-json';

export const OWNED_CMS_PUBLICATION_COOKIE='__Host-weact-cms';
const MAX_BODY_BYTES=1024,BODY_TIMEOUT_MS=5000;
const HEADERS={'Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
type Receipt={contentId:string;version:string;status:'published'}|{contentId:string;status:'revoked'};
export type LegacyCmsPublicationHttpRequest={resource:OwnedDraftResource;id:string;version:string};
type PublicationRequest=OwnedPublicationRequest|LegacyCmsPublicationHttpRequest;
type Publish<T extends PublicationRequest>=(token:string,input:T)=>Promise<unknown>;
type Revoke=(token:string,input:OwnedPublicationRequest)=>Promise<unknown>;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const HASH=/^sha256:[a-f0-9]{64}$/;
function response(status:number,code:string,extra:HeadersInit={}):Response{
 return Response.json({error:{code}},{status,headers:{...HEADERS,...extra}});
}
function cookie(request:Request):string|null{
 const raw=request.headers.get('cookie');if(!raw)return null;const values:string[]=[];
 for(const part of raw.split(';')){const at=part.indexOf('=');if(at>=0&&part.slice(0,at).trim()===OWNED_CMS_PUBLICATION_COOKIE)values.push(part.slice(at+1).trim());}
 return values.length===1&&/^[a-f0-9]{64}$/.test(values[0]!)?values[0]!:null;
}
async function bodyBytes(request:Request,declared:string|null):Promise<Uint8Array>{
 const reader=request.body?.getReader();if(!reader)throw new Error('invalid body');
 let timer:ReturnType<typeof setTimeout>|undefined,rejectDeadline:((reason:unknown)=>void)|undefined;
 const abort=()=>rejectDeadline?.(new Error('request aborted'));
 try{
  const deadline=new Promise<never>((_,reject)=>{rejectDeadline=reject;timer=setTimeout(()=>reject(new Error('body deadline')),BODY_TIMEOUT_MS);});
  request.signal.addEventListener('abort',abort,{once:true});if(request.signal.aborted)throw new Error('request aborted');
  const chunks:Uint8Array[]=[];let size=0;
  for(;;){const part=await Promise.race([reader.read(),deadline]);if(request.signal.aborted)throw new Error('request aborted');if(part.done)break;
   if(!ArrayBuffer.isView(part.value)||Object.prototype.toString.call(part.value)!=='[object Uint8Array]')throw new Error('invalid chunk');
   const view=part.value as Uint8Array;size+=view.byteLength;if(size>MAX_BODY_BYTES)throw new Error('body too large');chunks.push(new Uint8Array(view.buffer,view.byteOffset,view.byteLength));
  }
  if(size===0||(declared!==null&&Number(declared)!==size))throw new Error('body length mismatch');
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return bytes;
 }finally{
  clearTimeout(timer);request.signal.removeEventListener('abort',abort);
  try{void reader.cancel().catch(()=>{});}catch{/* Fixed error response wins. */}
  try{reader.releaseLock();}catch{/* Never wait for stalled input. */}
 }
}
function ownRecord(value:unknown,keys:readonly string[]):Record<string,unknown>|null{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length)return null;
 const descriptors=Object.getOwnPropertyDescriptors(value);
 if(keys.some(key=>!Object.hasOwn(descriptors,key)||!descriptors[key]!.enumerable||!Object.hasOwn(descriptors[key]!,'value')))return null;
 return Object.fromEntries(keys.map(key=>[key,descriptors[key]!.value]));
}
function input(value:unknown,id:string,versionFormat:'generation'|'legacy-cas'):PublicationRequest|null{
 const row=ownRecord(value,['resource','version']);if(!row||typeof row.resource!=='string'||!OWNED_DRAFT_RESOURCES.includes(row.resource as OwnedDraftResource)||
  (versionFormat==='generation'?(!Number.isSafeInteger(row.version)||(row.version as number)<1):(typeof row.version!=='string'||!HASH.test(row.version))))return null;
 return versionFormat==='generation'?{id,resource:row.resource as OwnedDraftResource,version:row.version as number}:{id,resource:row.resource as OwnedDraftResource,version:row.version as string};
}
function receipt(value:unknown,id:string,operation:'publish'|'revoke'):Receipt|null{
 if(operation==='publish'){
  const row=ownRecord(value,['contentId','version','status']);if(!row||row.contentId!==id||typeof row.version!=='string'||!HASH.test(row.version)||row.status!=='published')return null;
  return {contentId:id,version:row.version,status:'published'};
 }
 const row=ownRecord(value,['contentId','status']);if(!row||row.contentId!==id||row.status!=='revoked')return null;
 return {contentId:id,status:'revoked'};
}
function isUuid(value:string):boolean{return UUID.test(value);}

/** CSRF-checked, no-store HTTP boundary for owner-only native UUID publication. */
export function createOwnedCmsPublicationHandler<T extends PublicationRequest=OwnedPublicationRequest>(options:{publicOrigin:string;publish:Publish<T>;revoke:Revoke;pathPrefix?:string;versionFormat?:'generation'|'legacy-cas'}){
 const origin=new URL(options.publicOrigin);
 if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw new Error('Invalid CMS public origin');
 const pathPrefix=options.pathPrefix??'/api/cms/owned-drafts';
 const versionFormat=options.versionFormat??'generation';
 if(!/^\/api\/cms\/[a-z-]+$/.test(pathPrefix))throw new Error('Invalid CMS publication path');
 return async function handle(request:Request,id:string,operation:'publish'|'revoke'):Promise<Response>{
  const method=operation==='publish'?'POST':'DELETE',path=`${pathPrefix}/${id}/publish`;
  if(request.method!==method)return response(405,'METHOD_NOT_ALLOWED',{Allow:method});
  const url=new URL(request.url);
  if(url.origin!==origin.origin||url.pathname!==path||url.search||url.hash||!isUuid(id))return response(400,'INVALID_REQUEST');
  if(request.headers.get('origin')!==origin.origin||request.headers.get('sec-fetch-site')==='cross-site')return response(403,'ORIGIN_FORBIDDEN');
  const token=cookie(request);if(!token)return response(401,'AUTH_REQUIRED');
  if(request.headers.get('content-type')?.split(';',1)[0]?.trim().toLowerCase()!=='application/json')return response(400,'INVALID_REQUEST');
  const declared=request.headers.get('content-length');if(declared!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(declared)||Number(declared)>MAX_BODY_BYTES))return response(400,'INVALID_REQUEST');
  let parsed:PublicationRequest|null;
  try{parsed=input(cmsSourceJson(await bodyBytes(request,declared)),id,versionFormat);}catch{return response(400,'INVALID_REQUEST');}
  if(!parsed)return response(400,'INVALID_REQUEST');
  try{
   const raw=operation==='publish'?await options.publish(token,parsed as T):await options.revoke(token,parsed as OwnedPublicationRequest);
   const safe=receipt(raw,id,operation);if(!safe)return response(503,'SOURCE_UNAVAILABLE');
   return Response.json(safe,{status:200,headers:HEADERS});
  }catch(error){
   if(error instanceof CmsSessionError)return response(error.status,error.code);
   if(error instanceof CmsPublicationServiceError)return response(error.status,error.code);
   return response(503,'SOURCE_UNAVAILABLE');
  }
 };
}
