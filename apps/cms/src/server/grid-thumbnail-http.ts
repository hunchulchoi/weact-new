import 'server-only';
import {readLegacyEditorPhoto} from './legacy-editor-photo-source';
import {ownedCmsRequestUrl} from './owned-cms-origin';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';
import {ownedCmsSessionRuntime} from './owned-cms-session-runtime';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {PostgresLegacyPublicReadRepository} from '@/infrastructure/postgres-legacy-public-read-repository';
import {PublicContentPhotoSource} from './public-content-photo-source';
import {PublicAnimalPhotoSource} from './public-animal-photo-source';
import {CmsSessionError} from '@/application/cms-session-resolver';
import {CmsSourceError} from './cms-source-error';
import {PublicContentSourceError} from './public-content-error';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
const error=(status:number,code:string)=>Response.json({error:{code}},{status,headers});
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const RESOURCES=['animals','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
export async function gridThumbnailRequest(request:Request){
 if(request.method!=='GET')return error(405,'METHOD_NOT_ALLOWED');
 const controller=new AbortController(),signal=AbortSignal.any([request.signal,controller.signal]);let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;if(!origin)return error(503,'SOURCE_UNAVAILABLE');const url=ownedCmsRequestUrl(request,origin);
  if(!url||url.pathname!=='/api/cms/grid-thumbnail'||url.hash||![2,3].includes(url.searchParams.size)||[...url.searchParams.keys()].some(k=>!['resource','id','ordinal'].includes(k))||['resource','id'].some(key=>url.searchParams.getAll(key).length!==1))return error(400,'INVALID_REQUEST');
  if(request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')!==null&&request.headers.get('origin')!==origin)return error(403,'ORIGIN_FORBIDDEN');
  const resource=url.searchParams.get('resource')!,id=url.searchParams.get('id')!,publicId=resource==='animals'?id:id.slice(7);
  if(!RESOURCES.includes(resource)||!UUID.test(publicId)||resource!=='animals'&&!id.startsWith('legacy:'))return error(400,'INVALID_REQUEST');
  const rawOrdinal=url.searchParams.get('ordinal');
  if(rawOrdinal!==null&&(resource==='animals'||url.searchParams.getAll('ordinal').length!==1||!/^(0|[1-9][0-9]{0,3})$/.test(rawOrdinal)))return error(400,'INVALID_REQUEST');
  const ordinal=rawOrdinal===null?undefined:Number(rawOrdinal),variant=ordinal===undefined?'card_320':'card_640';
  const token=readOwnedCmsSessionToken(request);if(!token)return error(401,'AUTH_REQUIRED');
  const work=(async()=>{
   const proof=await ownedCmsSessionRuntime.resolve(token),db=cmsPostgresRuntime();
   async function authorized(){const grant=await db.access.resolve(proof.actorId,resource);if(grant?.actorId!==proof.actorId||grant.resource!==resource||grant.view!==true)throw new CmsSourceError('FORBIDDEN',403);}
   await authorized();
   let image;
   if(resource==='animals')image=await new PublicAnimalPhotoSource(origin).read({publicId,variant:'card_320'},signal);
   else {
    // Bind the requested identifier to its actual board and current CMS read grant.
    const document=await db.legacyCmsReads.detail(proof.actorId,resource,id);
    const repository=new PostgresLegacyPublicReadRepository(db.pool);
    const photo=await repository.contentPhoto(publicId,variant,ordinal);
    if(!photo&&ordinal!==undefined)image=await readLegacyEditorPhoto(document.legacyMediaReferences?.[ordinal],signal);
    else {if(!photo)throw new PublicContentSourceError('NOT_FOUND',404);
    image=await new PublicContentPhotoSource(origin,ordinal===undefined?{}:{repository:{contentPhoto:(owner,size)=>repository.contentPhoto(owner,size,ordinal)}}).read({publicId,documentVersion:photo.documentVersion,variant},signal);}
   }
   const current=await ownedCmsSessionRuntime.resolve(token);if(current.identityVersion!==proof.identityVersion)throw new CmsSessionError('AUTH_REQUIRED');await authorized();
   if(signal.aborted)throw new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
   if(!(image.bytes instanceof Uint8Array)||image.mime!=='image/webp'||image.bytes.byteLength<12||image.bytes.byteLength>20*1024*1024)throw new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
   return new Response(Uint8Array.from(image.bytes).buffer,{headers:{...headers,'Content-Type':'image/webp','Content-Length':String(image.bytes.byteLength)}});
  })();
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new PublicContentSourceError('SOURCE_UNAVAILABLE',503));},8000);});
  return await Promise.race([work,deadline]);
 }catch(e){if(e instanceof CmsSessionError||e instanceof CmsSourceError||e instanceof PublicContentSourceError)return error(e.status,e.code);return error(503,'SOURCE_UNAVAILABLE');}
 finally{clearTimeout(timer);controller.abort();}
}
