import 'server-only';
import {createHash,randomUUID} from 'node:crypto';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {ownedCmsSessionRuntime} from './owned-cms-session-runtime';
import {OwnedCmsMediaError,type OwnedCmsMediaUploadInput,type OwnedCmsMediaReadResult} from '../application/owned-cms-media-service';
import {OwnedCmsSharpImageProcessor} from '../infrastructure/owned-cms-image-processor';
import {S3ObjectStore,parseS3ObjectStoreConfig,type CmsStoredObjectReference} from '../infrastructure/s3-object-store';
import {OWNED_CMS_MEDIA_VARIANTS,type OwnedCmsMediaVariant} from '../contracts/owned-cms-media';
type Variant=CmsStoredObjectReference&{width:number;height:number};
const fail=(code:'FORBIDDEN'|'CONFLICT'|'SOURCE_UNAVAILABLE'):never=>{throw new OwnedCmsMediaError(code)};
const digest=(bytes:Uint8Array)=>createHash('sha256').update(bytes).digest('hex');
function store(){return new S3ObjectStore({config:parseS3ObjectStoreConfig()});}
async function authority(token:string,edit:boolean){const proof=await ownedCmsSessionRuntime.resolve(token),grant=await cmsPostgresRuntime().access.resolve(proof.actorId,'animals');if(grant?.actorId!==proof.actorId||grant.resource!=='animals'||!grant.view||edit&&!grant.edit)fail('FORBIDDEN');return proof;}
function result(assetId:string,variants:Record<OwnedCmsMediaVariant,Variant>,replayed:boolean){return{assetId,assetVersion:1,processingStatus:'ready',replayed,variants:Object.fromEntries(OWNED_CMS_MEDIA_VARIANTS.map(name=>{const v=variants[name];return[name,{sha256:v.sha256,width:v.width,height:v.height,byteSize:v.byteSize}]}))};}
export async function uploadAnimalMedia(input:OwnedCmsMediaUploadInput){
 const before=await authority(input.token,true),db=cmsPostgresRuntime(),client=await db.pool.connect();let active=false;
 try{await client.query('BEGIN');active=true;await client.query("SET LOCAL statement_timeout='2000ms'");await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[JSON.stringify(['animal-media',before.actorId,input.mutationId])]);
  const animal=await client.query('SELECT id FROM weact_cms.cms_owned_animals WHERE id=$1::uuid AND author_id=$2 FOR SHARE',[input.draftId,before.actorId]);if(animal.rowCount!==1)fail('FORBIDDEN');
  const hash=createHash('sha256').update(input.mimeType).update('\0').update(input.bytes).digest('hex'),existing=await client.query('SELECT asset_id::text,animal_id::text,request_hash,variants FROM weact_cms.cms_animal_media_assets WHERE uploaded_by=$1 AND mutation_id=$2::uuid',[before.actorId,input.mutationId]);
  if(existing.rowCount===1){const row=existing.rows[0]!;if(row.animal_id!==input.draftId||row.request_hash!==hash)fail('CONFLICT');await client.query('COMMIT');active=false;return result(String(row.asset_id),row.variants as Record<OwnedCmsMediaVariant,Variant>,true);}
  const count=await client.query('SELECT count(*)::int AS count FROM weact_cms.cms_animal_media_assets WHERE animal_id=$1::uuid',[input.draftId]);if(Number(count.rows[0]?.count)>=100)fail('CONFLICT');
  const image=await new OwnedCmsSharpImageProcessor().process(input.bytes,input.mimeType),assetId=randomUUID(),s3=store();
  const original:CmsStoredObjectReference={kind:'originals',objectKey:`cms/originals/${assetId}/v1/source.${image.original.extension}`,assetUuid:assetId,assetVersion:1,sha256:digest(image.original.bytes),mimeType:image.original.mimeType,byteSize:image.original.bytes.length};await s3.write(original,image.original.bytes);
  const variants={} as Record<OwnedCmsMediaVariant,Variant>;
  for(const name of OWNED_CMS_MEDIA_VARIANTS){const data=image.variants[name],reference:Variant={kind:'derivatives',objectKey:`cms/derivatives/${assetId}/v1/webp-v1/${name}.webp`,assetUuid:assetId,assetVersion:1,variant:name,sha256:digest(data.bytes),mimeType:'image/webp',byteSize:data.bytes.length,width:data.width,height:data.height};const {width:_width,height:_height,...stored}=reference;await s3.write(stored,data.bytes);variants[name]=reference;}
  const after=await authority(input.token,true);if(after.actorId!==before.actorId||after.identityVersion!==before.identityVersion)fail('FORBIDDEN');
  await client.query('INSERT INTO weact_cms.cms_animal_media_assets(asset_id,animal_id,uploaded_by,mutation_id,request_hash,original,variants) VALUES($1::uuid,$2::uuid,$3,$4::uuid,$5,$6::jsonb,$7::jsonb)',[assetId,input.draftId,before.actorId,input.mutationId,hash,JSON.stringify(original),JSON.stringify(variants)]);await client.query('COMMIT');active=false;return result(assetId,variants,false);
 }catch(error){if(active)await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
async function readVariant(assetId:string,variant:OwnedCmsMediaVariant,sha256:string,actorId:string):Promise<OwnedCmsMediaReadResult>{
 const db=cmsPostgresRuntime(),sql=`SELECT a.variants,p.version::text AS version,p.body_html FROM weact_cms.cms_animal_media_assets a JOIN weact_cms.cms_owned_animals p ON p.id=a.animal_id WHERE a.asset_id=$1::uuid AND p.author_id=$2`;
 const read=()=>db.pool.query(sql,[assetId,actorId]),row=(await read()).rows[0];if(!row)fail('FORBIDDEN');const ref=(row.variants as Record<string,Variant>)[variant];if(!ref||ref.sha256!==sha256||ref.assetUuid!==assetId||ref.variant!==variant)fail('FORBIDDEN');
 const {width,height,...reference}=ref,bytes=await store().read(reference);const current=(await read()).rows[0];if(!current||current.version!==row.version)fail('FORBIDDEN');return{bytes,mimeType:'image/webp',sha256,width,height};
}
export async function readAnimalMedia(input:{token:string;assetId:string;variant:OwnedCmsMediaVariant;sha256:string}){const before=await authority(input.token,false),image=await readVariant(input.assetId,input.variant,input.sha256,before.actorId),after=await authority(input.token,false);if(before.identityVersion!==after.identityVersion||before.actorId!==after.actorId)fail('FORBIDDEN');return image;}
