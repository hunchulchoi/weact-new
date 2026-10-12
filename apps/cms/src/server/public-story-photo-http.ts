import 'server-only';
import {PostgresLegacyContentCatalog} from '@/infrastructure/postgres-legacy-content-catalog';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {readLegacyEditorPhoto} from './legacy-editor-photo-source';
import {PublicContentSourceError} from './public-content-error';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'};
const error=(status:number,code:string)=>Response.json({error:{code}},{status,headers});
type Lookup=(id:string,version:string,ordinal:number)=>Promise<unknown|null>;
export function createPublicStoryPhotoHandler(deps:{lookup?:Lookup;read?:typeof readLegacyEditorPhoto}={}){
 return async(request:Request,params:Promise<{id:string}>):Promise<Response>=>{
  if(request.method!=='GET')return error(405,'METHOD_NOT_ALLOWED');
  const controller=new AbortController(),signal=AbortSignal.any([request.signal,controller.signal]);let timer:ReturnType<typeof setTimeout>|undefined;
  try{
   const {id}=await params,url=new URL(request.url),version=url.searchParams.get('documentVersion'),raw=url.searchParams.get('ordinal');
   if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)||url.pathname!=='/public/story-photos/'+id||url.hash||url.search.length>256||url.searchParams.size!==2||url.searchParams.getAll('documentVersion').length!==1||url.searchParams.getAll('ordinal').length!==1||!version||!/^sha256:[a-f0-9]{64}$/.test(version)||raw===null||!/^(0|[1-9][0-9]{0,3})$/.test(raw))return error(400,'INVALID_REQUEST');
   const canonical=new Set(new URLSearchParams({documentVersion:version,ordinal:raw}).toString().split('&'));if(url.search.slice(1).split('&').some(pair=>!canonical.has(pair)))return error(400,'INVALID_REQUEST');
   const lookup:Lookup=deps.lookup??((owner,v,ordinal)=>new PostgresLegacyContentCatalog(cmsPostgresRuntime().pool).publicPhotoReference(owner,v,ordinal));
   const work=(async()=>{
    const before=await lookup(id,version,Number(raw));if(!before)throw new PublicContentSourceError('NOT_FOUND',404);
    const image=await (deps.read??readLegacyEditorPhoto)(before,signal);
    const after=await lookup(id,version,Number(raw));if(!after)throw new PublicContentSourceError('NOT_FOUND',404);
    if(JSON.stringify(before)!==JSON.stringify(after))throw new PublicContentSourceError('CONFLICT',409);
    if(signal.aborted||image.mime!=='image/webp'||!(image.bytes instanceof Uint8Array)||image.bytes.byteLength<12||image.bytes.byteLength>20*1024*1024)throw new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
    return new Response(Uint8Array.from(image.bytes).buffer,{headers:{...headers,'Content-Type':'image/webp','Content-Length':String(image.bytes.byteLength),'X-Weact-Image-Width':String(image.width),'X-Weact-Image-Height':String(image.height)}});
   })();
   const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new PublicContentSourceError('SOURCE_UNAVAILABLE',503));},8000);});
   return await Promise.race([work,deadline]);
  }catch(e){if(e instanceof PublicContentSourceError&&[400,404,409].includes(e.status))return error(e.status,e.code);return error(503,'SOURCE_UNAVAILABLE');}
  finally{clearTimeout(timer);controller.abort();}
 };
}
export const publicStoryPhotoRequest=createPublicStoryPhotoHandler();
