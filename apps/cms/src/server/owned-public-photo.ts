import 'server-only';
import {createHash} from 'node:crypto';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {S3ObjectStore,parseS3ObjectStoreConfig} from '../infrastructure/s3-object-store';
const headers={'Cache-Control':'public, max-age=0, must-revalidate','X-Content-Type-Options':'nosniff'};
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export async function ownedPublicPhotoRequest(request:Request,id:string):Promise<Response>{
 try{
  const url=new URL(request.url),ordinal=url.searchParams.get('ordinal'),version=url.searchParams.get('version');
  if(!UUID.test(id)||!ordinal||!/^(?:0|[1-9][0-9]?)$/.test(ordinal)||!version||!/^sha256:[a-f0-9]{64}$/.test(version)||[...url.searchParams.keys()].some(k=>!['ordinal','version'].includes(k)))return Response.json({error:{code:'INVALID_REQUEST'}},{status:400,headers});
  const pool=cmsPostgresRuntime().pool;
  const read=()=>pool.query(`SELECT v.object_key,v.sha256,v.byte_size,v.mime_type,m.asset_id FROM weact_cms.cms_owned_publication_media m
   JOIN weact_cms.cms_owned_publications p USING(content_id) JOIN weact_cms.cms_owned_media_assets a USING(asset_id)
   JOIN weact_cms.cms_owned_media_rights r USING(asset_id) JOIN weact_cms.cms_owned_media_variants v USING(asset_id)
   WHERE m.content_id=$1 AND m.ordinal=$2 AND p.version=$3 AND p.status='published' AND (p.published_at IS NULL OR p.published_at<=statement_timestamp()) AND v.variant='detail_960' AND a.processing_status='ready' AND r.actor_id=a.owner_actor_id`,[id,Number(ordinal),version]);
  const row=(await read()).rows[0];if(!row)return new Response(null,{status:404,headers});
  const bytes=await new S3ObjectStore({config:parseS3ObjectStoreConfig()}).read({kind:'derivatives',objectKey:row.object_key,assetUuid:row.asset_id,assetVersion:1,variant:'detail_960',sha256:row.sha256,mimeType:'image/webp',byteSize:Number(row.byte_size)});
  if(createHash('sha256').update(bytes).digest('hex')!==row.sha256)throw new Error();
  const current=(await read()).rows[0];if(!current||current.sha256!==row.sha256)return new Response(null,{status:404,headers});
  return new Response(bytes.buffer as ArrayBuffer,{headers:{...headers,'Content-Type':'image/webp','Content-Length':String(bytes.byteLength)}});
 }catch{return Response.json({error:{code:'SOURCE_UNAVAILABLE'}},{status:503,headers});}
}
