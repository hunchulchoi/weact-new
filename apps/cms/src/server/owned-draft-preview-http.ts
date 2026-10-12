import {CmsDraftServiceError} from '../application/cms-draft-service';
import {CmsSessionError} from '../application/cms-session-resolver';
import {OWNED_DRAFT_RESOURCES} from '../contracts/owned-cms-draft';
import type {OwnedDraftPreviewInput} from '../contracts/owned-cms-draft-preview';
import {cmsSourceJson} from './cms-source-json';
import {ownedCmsPublicOrigin,ownedCmsRequestUrl} from './owned-cms-origin';

export const OWNED_CMS_SESSION_COOKIE='__Host-weact-cms';
const MAX_BODY_BYTES=1024;
const BODY_TIMEOUT_MS=5000;
const HEADERS={'Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
type Preview=(input:OwnedDraftPreviewInput,token:string)=>Promise<unknown|null>;
function response(status:number,code:string,extra:HeadersInit={}):Response{return Response.json({error:{code}},{status,headers:{...HEADERS,...extra}});}
function cookie(request:Request):string|null{
 const raw=request.headers.get('cookie');if(!raw)return null;const values:string[]=[];
 for(const part of raw.split(';')){const at=part.indexOf('=');if(at<0)continue;if(part.slice(0,at).trim()===OWNED_CMS_SESSION_COOKIE)values.push(part.slice(at+1).trim());}
 return values.length===1&&/^[a-f0-9]{64}$/.test(values[0]!)?values[0]!:null;
}
function uuid(value:string):boolean{return /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);}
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
  try{void reader.cancel().catch(()=>{});}catch{/* Cleanup cannot replace the fixed response. */}
  try{reader.releaseLock();}catch{/* Never await a stalled stream read. */}
 }
}
function input(value:unknown,id:string):OwnedDraftPreviewInput|null{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)return null;
 const row=value as Record<string,unknown>,keys=Object.keys(row);
 if(keys.length!==2||!keys.includes('resource')||!keys.includes('version'))return null;
 if(typeof row.resource!=='string'||!OWNED_DRAFT_RESOURCES.includes(row.resource as OwnedDraftPreviewInput['resource'])||!Number.isSafeInteger(row.version)||(row.version as number)<1)return null;
 return {id,resource:row.resource as OwnedDraftPreviewInput['resource'],version:row.version as number};
}
export function createOwnedDraftPreviewHandler(options:{publicOrigin:string;preview:Preview}){
 const expectedOrigin=ownedCmsPublicOrigin(options.publicOrigin);
 return async function handle(request:Request,id:string):Promise<Response>{
  if(request.method!=='POST')return response(405,'METHOD_NOT_ALLOWED',{Allow:'POST'});
  const url=ownedCmsRequestUrl(request,expectedOrigin);
  if(!url||url.pathname!==`/api/cms/owned-drafts/${id}/preview`||url.search||url.hash||!uuid(id))return response(400,'INVALID_REQUEST');
  const origin=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
  if(origin!==expectedOrigin||site==='cross-site')return response(403,'ORIGIN_FORBIDDEN');
  const token=cookie(request);if(!token)return response(401,'AUTH_REQUIRED');
  if(request.headers.get('content-type')?.split(';',1)[0]?.trim().toLowerCase()!=='application/json')return response(400,'INVALID_REQUEST');
  const length=request.headers.get('content-length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_BODY_BYTES))return response(400,'INVALID_REQUEST');
  let payload:unknown;
  try{payload=cmsSourceJson(await bodyBytes(request,length));}catch{return response(400,'INVALID_REQUEST');}
  const parsed=input(payload,id);if(!parsed)return response(400,'INVALID_REQUEST');
  try{
   const result=await options.preview(parsed,token);if(result===null)return response(404,'DRAFT_NOT_FOUND');
   return Response.json(result,{status:200,headers:HEADERS});
  }catch(error){
   if(error instanceof CmsSessionError)return response(error.status,error.code);
   if(error instanceof CmsDraftServiceError)return response(error.status,error.code);
   return response(503,'SOURCE_UNAVAILABLE');
  }
 };
}
