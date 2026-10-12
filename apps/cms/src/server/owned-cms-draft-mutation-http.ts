import {CmsDraftServiceError} from '../application/cms-draft-service';
import {CmsSessionError} from '../application/cms-session-resolver';
import {OWNED_DRAFT_RESOURCES,type OwnedDraftResource} from '../contracts/owned-cms-draft';
import {cmsSourceJson} from './cms-source-json';
import {ownedCmsRequestUrl} from './owned-cms-origin';

export const OWNED_CMS_DRAFT_COOKIE='__Host-weact-cms';
const BODY_MAX_BYTES=5*1024*1024,BODY_TIMEOUT_MS=5000;
const HEADERS={'Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
export type OwnedDraftMutationInput={mutationId:string;resource:OwnedDraftResource;title:string;body:string;version?:number};
type Mutate=(operation:'create'|'update',id:string|null,input:OwnedDraftMutationInput,token:string)=>Promise<unknown>;
function fail(status:number,code:string,headers:HeadersInit={}):Response{return Response.json({error:{code}},{status,headers:{...HEADERS,...headers}});}
function uuid(value:unknown):value is string{return typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);}
function session(request:Request):string|null{const raw=request.headers.get('cookie');if(!raw)return null;const values:string[]=[];for(const part of raw.split(';')){const at=part.indexOf('=');if(at>=0&&part.slice(0,at).trim()===OWNED_CMS_DRAFT_COOKIE)values.push(part.slice(at+1).trim());}return values.length===1&&/^[a-f0-9]{64}$/.test(values[0]!)?values[0]!:null;}
async function bodyBytes(request:Request,declared:string|null):Promise<Uint8Array>{
 const reader=request.body?.getReader();if(!reader)throw new Error('invalid body');let timer:ReturnType<typeof setTimeout>|undefined,rejectDeadline:((reason:unknown)=>void)|undefined;const abort=()=>rejectDeadline?.(new Error('aborted'));
 try{const deadline=new Promise<never>((_,reject)=>{rejectDeadline=reject;timer=setTimeout(()=>reject(new Error('timeout')),BODY_TIMEOUT_MS);});request.signal.addEventListener('abort',abort,{once:true});if(request.signal.aborted)throw new Error('aborted');
  const chunks:Uint8Array[]=[];let size=0;for(;;){const part=await Promise.race([reader.read(),deadline]);if(request.signal.aborted)throw new Error('aborted');if(part.done)break;if(!ArrayBuffer.isView(part.value)||Object.prototype.toString.call(part.value)!=='[object Uint8Array]')throw new Error('chunk');const view=part.value as Uint8Array;size+=view.byteLength;if(size>BODY_MAX_BYTES)throw new Error('large');chunks.push(new Uint8Array(view.buffer,view.byteOffset,view.byteLength));}
  if(size===0||(declared!==null&&Number(declared)!==size))throw new Error('length');const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return bytes;
 }finally{clearTimeout(timer);request.signal.removeEventListener('abort',abort);try{void reader.cancel().catch(()=>{});}catch{/* Fixed error is authoritative. */}try{reader.releaseLock();}catch{/* Do not wait on stalled input. */}}
}
function command(value:unknown,operation:'create'|'update',id:string|null):OwnedDraftMutationInput|null{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)return null;const row=value as Record<string,unknown>,keys=Object.keys(row),allowed=operation==='create'?['mutationId','resource','title','body']:['mutationId','resource','title','body','version'];
 if(Reflect.ownKeys(row).length!==allowed.length||keys.length!==allowed.length||allowed.some(key=>!Object.hasOwn(row,key)))return null;
 if(!uuid(row.mutationId)||typeof row.resource!=='string'||!OWNED_DRAFT_RESOURCES.includes(row.resource as OwnedDraftResource))return null;
 if(typeof row.title!=='string'||!row.title.isWellFormed()||!row.title.trim()||[...row.title].length>300||Buffer.byteLength(row.title)>1200||/[\u0000-\u001f\u007f]/.test(row.title))return null;
 if(typeof row.body!=='string'||!row.body.isWellFormed()||Buffer.byteLength(row.body)>2*1024*1024||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(row.body))return null;
 if(operation==='update'&&(!id||!Number.isSafeInteger(row.version)||(row.version as number)<1))return null;
 return {mutationId:row.mutationId,resource:row.resource as OwnedDraftResource,title:row.title,body:row.body,...(operation==='update'?{version:row.version as number}:{})};
}
function safeResult(value:unknown):{draft:{id:string;resource:OwnedDraftResource;version:number;title:string;body:string;updatedAt:string};replayed:boolean}|null{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype)return null;const result=value as Record<string,unknown>;if(Object.keys(result).length!==2||typeof result.replayed!=='boolean'||!result.draft||typeof result.draft!=='object')return null;const row=result.draft as Record<string,unknown>;
 if(!uuid(row.id)||row.source!=='next'||row.status!=='draft'||typeof row.resource!=='string'||!OWNED_DRAFT_RESOURCES.includes(row.resource as OwnedDraftResource)||!Number.isSafeInteger(row.version)||(row.version as number)<1||typeof row.title!=='string'||typeof row.body!=='string'||typeof row.updatedAt!=='string'||!Number.isFinite(Date.parse(row.updatedAt)))return null;
 return {draft:{id:row.id,resource:row.resource as OwnedDraftResource,version:row.version as number,title:row.title,body:row.body,updatedAt:row.updatedAt},replayed:result.replayed};
}
export function createOwnedCmsDraftMutationHandler(options:{publicOrigin:string;mutate:Mutate}){
 const origin=new URL(options.publicOrigin);if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw new Error('Invalid CMS public origin');
 return async function handle(request:Request,operation:'create'|'update',id:string|null=null):Promise<Response>{
  const method=operation==='create'?'POST':'PUT',path=operation==='create'?'/api/cms/owned-drafts':`/api/cms/owned-drafts/${id}`;
  if(request.method!==method)return fail(405,'METHOD_NOT_ALLOWED',{Allow:method});const url=ownedCmsRequestUrl(request,origin.origin);
  if(!url||url.pathname!==path||url.search||url.hash||operation==='update'&&!uuid(id))return fail(400,'INVALID_REQUEST');
  if(request.headers.get('origin')!==origin.origin||request.headers.get('sec-fetch-site')==='cross-site')return fail(403,'ORIGIN_FORBIDDEN');
  const token=session(request);if(!token)return fail(401,'AUTH_REQUIRED');if(request.headers.get('content-type')?.split(';',1)[0]?.trim().toLowerCase()!=='application/json')return fail(400,'INVALID_REQUEST');
  const length=request.headers.get('content-length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>BODY_MAX_BYTES))return fail(400,'INVALID_REQUEST');
  let input:OwnedDraftMutationInput|null;try{input=command(cmsSourceJson(await bodyBytes(request,length)),operation,id);}catch{return fail(400,'INVALID_REQUEST');}if(!input)return fail(400,'INVALID_REQUEST');
  try{const result=safeResult(await options.mutate(operation,id,input,token));if(!result)return fail(503,'SOURCE_UNAVAILABLE');return Response.json(result,{status:200,headers:HEADERS});}
  catch(error){if(error instanceof CmsSessionError)return fail(error.status,error.code);if(error instanceof CmsDraftServiceError)return fail(error.status,error.code);return fail(503,'SOURCE_UNAVAILABLE');}
 };
}
