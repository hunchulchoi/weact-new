import 'server-only';
import {cmsSourceJson} from './cms-source-json';
import {ownedCmsRequestUrl} from './owned-cms-origin';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';
import {ownedCmsSessionRuntime} from './owned-cms-session-runtime';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {CmsSessionError} from '@/application/cms-session-resolver';
import {CmsSourceError} from './cms-source-error';
const HEADERS={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
const error=(status:number,code:string)=>Response.json({error:{code}},{status,headers:HEADERS});
async function input(request:Request){
 const length=request.headers.get('content-length'),limit=2*1024*1024+65536+8192;
 if(request.headers.get('content-type')?.split(';')[0]?.trim()!=='application/json'||length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))throw new CmsSourceError('INVALID_REQUEST',400);
 const reader=request.body?.getReader();if(!reader)throw new CmsSourceError('INVALID_REQUEST',400);
 const chunks:Uint8Array[]=[];let size=0,timer:ReturnType<typeof setTimeout>|undefined;
 const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new CmsSourceError('INVALID_REQUEST',400)),5000);});
 try{for(;;){const chunk=await Promise.race([reader.read(),deadline]);if(chunk.done)break;size+=chunk.value.length;if(size>limit)throw new CmsSourceError('INVALID_REQUEST',400);chunks.push(chunk.value);}if(length!==null&&Number(length)!==size)throw new CmsSourceError('INVALID_REQUEST',400);const bytes=new Uint8Array(size);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}try{return cmsSourceJson(bytes);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}}
 finally{clearTimeout(timer);void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{/* Already closed. */}}
}
export async function catalogSaveRequest(request:Request){
 if(request.method!=='POST')return error(405,'METHOD_NOT_ALLOWED');
 try{
  const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;if(!origin)return error(503,'SOURCE_UNAVAILABLE');const url=ownedCmsRequestUrl(request,origin);
  if(!url||url.pathname!=='/api/cms/catalog/save'||url.search||url.hash)return error(400,'INVALID_REQUEST');
  if(request.headers.get('origin')!==origin||request.headers.get('sec-fetch-site')==='cross-site')return error(403,'ORIGIN_FORBIDDEN');
  const token=readOwnedCmsSessionToken(request);if(!token)return error(401,'AUTH_REQUIRED');
  const proof=await ownedCmsSessionRuntime.resolve(token);const result=await cmsPostgresRuntime().legacyCmsWrites.save(proof.actorId,await input(request));
  const current=await ownedCmsSessionRuntime.resolve(token);if(current.identityVersion!==proof.identityVersion)return error(401,'AUTH_REQUIRED');return Response.json(result,{headers:HEADERS});
 }catch(e){if(e instanceof CmsSessionError||e instanceof CmsSourceError)return error(e.status,e.code);return error(503,'SOURCE_UNAVAILABLE');}
}
