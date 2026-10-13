import 'server-only';
import {OWNED_DRAFT_RESOURCES,type OwnedDraftResource} from '@/contracts/owned-cms-draft';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';
import {ownedCmsRequestUrl} from './owned-cms-origin';
import {cmsSourceJson} from './cms-source-json';
import {DraftDeletionError,deleteOwnedDraft} from '@/infrastructure/postgres-owned-draft-deleter';
import {OwnedCmsDraftAuthority} from '@/application/owned-cms-draft-authority';
import {OwnedCmsSessionResolver} from '@/application/cms-session-resolver';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
const headers={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
const error=(status:number,code:string)=>Response.json({error:{code}},{status,headers});
export async function ownedCmsDraftDeleteRequest(request:Request,id:string){
 try{
  const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;if(!origin)return error(503,'SOURCE_UNAVAILABLE');const url=ownedCmsRequestUrl(request,origin);
  if(request.method!=='DELETE')return error(405,'METHOD_NOT_ALLOWED');
  if(!url||url.pathname!==`/api/cms/owned-drafts/${id}`||url.search||url.hash||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(id))return error(400,'INVALID_REQUEST');
  if(request.headers.get('origin')!==origin||request.headers.get('sec-fetch-site')==='cross-site')return error(403,'ORIGIN_FORBIDDEN');
  const token=readOwnedCmsSessionToken(request);if(!token)return error(401,'AUTH_REQUIRED');
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return error(400,'INVALID_REQUEST');
  const reader=request.body?.getReader();if(!reader)return error(400,'INVALID_REQUEST');let bytes=new Uint8Array(0),timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('Deadline')),5000);});
  try{for(;;){const c=await Promise.race([reader.read(),deadline]);if(c.done)break;if(bytes.length+c.value.length>1024)return error(400,'INVALID_REQUEST');const next=new Uint8Array(bytes.length+c.value.length);next.set(bytes);next.set(c.value,bytes.length);bytes=next;}}finally{clearTimeout(timer);void reader.cancel().catch(()=>{});}
  let input;try{input=cmsSourceJson(bytes) as Record<string,unknown>;}catch{return error(400,'INVALID_REQUEST');}
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==2||!OWNED_DRAFT_RESOURCES.includes(input.resource as OwnedDraftResource)||!Number.isSafeInteger(input.version)||Number(input.version)<1)return error(400,'INVALID_REQUEST');
  const db=cmsPostgresRuntime(),sessions=new OwnedCmsSessionResolver({sessions:db.sessions,identities:db.identities}),authority=new OwnedCmsDraftAuthority({sessions:{resolve:()=>sessions.resolve(token)},access:db.access});
  const result=await deleteOwnedDraft(db.pool,{id,resource:input.resource as string,version:input.version as number},()=>authority.authorize('delete',input.resource as OwnedDraftResource,id));
  return Response.json(result,{headers});
 }catch(e){if(e instanceof DraftDeletionError)return error(e.status,e.code);if(e&&typeof e==='object'&&'code'in e&&e.code==='AUTH_REQUIRED')return error(401,'AUTH_REQUIRED');return error(503,'SOURCE_UNAVAILABLE');}
}
