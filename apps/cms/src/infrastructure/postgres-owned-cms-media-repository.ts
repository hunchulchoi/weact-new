import 'server-only';
import type {OwnedCmsMediaManifest,OwnedCmsMediaDraftOwner,OwnedCmsMediaReceipt,OwnedCmsMediaRepository,OwnedCmsMediaTransaction,OwnedCmsMediaVariant} from '../contracts/owned-cms-media';
import {OWNED_CMS_MEDIA_VARIANTS} from '../contracts/owned-cms-media';

export type OwnedCmsMediaSqlResult<Row extends Record<string,unknown>=Record<string,unknown>>={rows:Row[];rowCount:number|null};
export interface OwnedCmsMediaSqlClient{query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values?:readonly unknown[]):Promise<OwnedCmsMediaSqlResult<Row>>;release():void;}
export interface OwnedCmsMediaSqlPool{connect():Promise<OwnedCmsMediaSqlClient>;}
export class OwnedCmsMediaRepositoryError extends Error{constructor(){super('Owned CMS media storage operation failed');this.name='OwnedCmsMediaRepositoryError';}}
const DRAFTS='weact_cms.cms_owned_drafts',ASSETS='weact_cms.cms_owned_media_assets',VARIANTS='weact_cms.cms_owned_media_variants',RECEIPTS='weact_cms.cms_owned_media_mutation_receipts';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function fail():never{throw new OwnedCmsMediaRepositoryError();}
class CallbackFailure{constructor(readonly cause:unknown){}}
function row(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))return fail();return value as Record<string,unknown>;}
function text(value:unknown):string{if(typeof value!=='string')return fail();return value;}
function int(value:unknown,min=1,max=Number.MAX_SAFE_INTEGER):number{const n=typeof value==='number'?value:typeof value==='string'&&/^(?:0|[1-9][0-9]*)$/.test(value)?Number(value):NaN;if(!Number.isSafeInteger(n)||n<min||n>max)return fail();return n;}
function iso(value:unknown):string{if(value instanceof Date&&Number.isFinite(value.getTime()))return value.toISOString().replace('.000Z','Z');if(typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().replace('.000Z','Z')===value)return value;return fail();}
function single<Row extends Record<string,unknown>>(rows:Row[]):Row|null{if(rows.length>1)return fail();return rows[0]??null;}
function media(value:unknown,variants:unknown[]):OwnedCmsMediaManifest{
 const r=row(value),assetId=text(r.asset_id),draftId=text(r.draft_id),ownerActorId=text(r.owner_actor_id),assetVersion=int(r.asset_version,1,1),createdAt=iso(r.created_at),mimeType=text(r.original_mime_type);
 if(!UUID.test(assetId)||!UUID.test(draftId)||!ownerActorId||!/^[0-9a-f]{64}$/.test(text(r.original_sha256))||!['image/jpeg','image/png','image/webp'].includes(mimeType)||r.processing_status!=='ready'||r.rights_status!=='pending')return fail();
 const extension=mimeType==='image/jpeg'?'jpg':mimeType==='image/png'?'png':'webp',originalKey=text(r.original_key);if(originalKey!==`cms/originals/${assetId}/v1/source.${extension}`)return fail();
 const manifestVariants={} as OwnedCmsMediaManifest['variants'];if(variants.length!==4)return fail();
 for(const item of variants){const v=row(item),name=text(v.variant) as OwnedCmsMediaVariant,sha256=text(v.sha256),objectKey=text(v.object_key);if(!OWNED_CMS_MEDIA_VARIANTS.includes(name)||Object.hasOwn(manifestVariants,name)||!/^[0-9a-f]{64}$/.test(sha256)||v.mime_type!=='image/webp'||objectKey!==`cms/derivatives/${assetId}/v1/webp-v1/${name}.webp`)return fail();manifestVariants[name]={objectKey,sha256,mimeType:'image/webp',byteSize:int(v.byte_size,12,20*1024*1024),width:int(v.width_px,1,1600),height:int(v.height_px,1,16384)};}
 if(Object.keys(manifestVariants).length!==4||Object.values(manifestVariants).some(v=>v.width*v.height>40000000))return fail();
 return {assetId,draftId,ownerActorId,assetVersion:1,createdAt,original:{objectKey:originalKey,sha256:text(r.original_sha256),mimeType:mimeType as OwnedCmsMediaManifest['original']['mimeType'],byteSize:int(r.original_byte_size,12,20*1024*1024)},variants:manifestVariants};
}
const ASSET_SELECT=`SELECT asset_id::text,draft_id::text,owner_actor_id,asset_version,original_key,original_sha256,original_mime_type,original_byte_size,processing_status,rights_status,to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at FROM ${ASSETS} WHERE asset_id=$1::uuid`;
const VARIANT_SELECT=`SELECT variant,object_key,sha256,mime_type,byte_size,width_px,height_px FROM ${VARIANTS} WHERE asset_id=$1::uuid AND asset_version=1 ORDER BY variant`;
const LIBRARY_SELECT=`SELECT asset_id::text,draft_id::text,owner_actor_id,asset_version,original_key,original_sha256,original_mime_type,original_byte_size,processing_status,rights_status,to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at FROM ${ASSETS} WHERE draft_id=$1::uuid AND owner_actor_id=$2 AND processing_status='ready' AND rights_status='pending' ORDER BY created_at DESC,asset_id LIMIT $3`;

/** One transaction per callback, serialized by (actor,mutation) lock; callbacks never replay. */
export class PostgresOwnedCmsMediaRepository implements OwnedCmsMediaRepository{
 constructor(private readonly pool:OwnedCmsMediaSqlPool){}
 async transaction<T>(actorId:string,mutationId:string,callback:(tx:OwnedCmsMediaTransaction)=>Promise<T>):Promise<T>{
  if(!actorId||Buffer.byteLength(actorId)>512||!UUID.test(mutationId))return fail();let client:OwnedCmsMediaSqlClient;try{client=await this.pool.connect();}catch{return fail();}
  let began=false,commitAttempted=false;
  try{
   await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');began=true;
   await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,[JSON.stringify([actorId,mutationId])]);let active=true;
   const query=async<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values:readonly unknown[]=[]):Promise<OwnedCmsMediaSqlResult<Row>>=>{if(!active)return fail();return client.query<Row>(sql,values);};
   const transaction:OwnedCmsMediaTransaction={
    async lockDraft(id){if(!UUID.test(id))return fail();const result=await query(`SELECT id::text,resource,author_id,status FROM ${DRAFTS} WHERE id=$1::uuid AND source='next' AND status='draft' AND deleted_at IS NULL FOR UPDATE`,[id]);const found=single(result.rows);if(!found)return null;const draftId=text(found.id),resource=text(found.resource),authorId=text(found.author_id);if(draftId!==id||!['stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'].includes(resource)||!authorId||found.status!=='draft')return fail();return {id:draftId,resource:resource as OwnedCmsMediaDraftOwner['resource'],authorId,status:'draft'};},
    async readReceipt(actor,mutation){const result=await query(`SELECT actor_id,draft_id::text,mutation_id::text,request_hash,asset_id::text FROM ${RECEIPTS} WHERE actor_id=$1 AND mutation_id=$2::uuid`,[actor,mutation]);const found=single(result.rows);if(!found)return null;const saved={actorId:text(found.actor_id),draftId:text(found.draft_id),mutationId:text(found.mutation_id),requestHash:text(found.request_hash),assetId:text(found.asset_id)};if(saved.actorId!==actor||saved.mutationId!==mutation||!UUID.test(saved.draftId)||!UUID.test(saved.assetId)||!/^sha256:[0-9a-f]{64}$/.test(saved.requestHash))return fail();return saved;},
    async readManifest(assetId){if(!UUID.test(assetId))return fail();const result=await query(ASSET_SELECT,[assetId]),found=single(result.rows);if(!found)return null;const listed=await query(VARIANT_SELECT,[assetId]);return media(found,listed.rows);},
    async listManifests(draftId,ownerActorId,limit){if(!UUID.test(draftId)||typeof ownerActorId!=='string'||!ownerActorId||!ownerActorId.isWellFormed()||[...ownerActorId].length>128||Buffer.byteLength(ownerActorId)>512||/[\u0000-\u001f\u007f]/.test(ownerActorId)||!Number.isSafeInteger(limit)||limit<1||limit>51)return fail();const result=await query(LIBRARY_SELECT,[draftId,ownerActorId,limit]);if(result.rows.length>limit)return fail();const manifests=[];for(const found of result.rows){const assetId=text(found.asset_id);if(text(found.draft_id)!==draftId||text(found.owner_actor_id)!==ownerActorId) return fail();const listed=await query(VARIANT_SELECT,[assetId]);manifests.push(media(found,listed.rows));}return manifests;},
    async insert(manifest,receipt){
     if(manifest.assetId!==receipt.assetId||manifest.draftId!==receipt.draftId||manifest.ownerActorId!==receipt.actorId||receipt.mutationId!==mutationId||receipt.actorId!==actorId)return fail();
     const asset=await query(`INSERT INTO ${ASSETS}(asset_id,draft_id,owner_actor_id,asset_version,original_key,original_sha256,original_mime_type,original_byte_size,processing_status,rights_status,created_at) VALUES($1::uuid,$2::uuid,$3,1,$4,$5,$6,$7,'ready','pending',$8::timestamptz) ON CONFLICT DO NOTHING RETURNING asset_id`,[manifest.assetId,manifest.draftId,manifest.ownerActorId,manifest.original.objectKey,manifest.original.sha256,manifest.original.mimeType,manifest.original.byteSize,manifest.createdAt]);if(asset.rowCount!==1||asset.rows.length!==1)return false;
     for(const name of OWNED_CMS_MEDIA_VARIANTS){const v=manifest.variants[name],saved=await query(`INSERT INTO ${VARIANTS}(asset_id,asset_version,variant,object_key,sha256,mime_type,byte_size,width_px,height_px) VALUES($1::uuid,1,$2,$3,$4,'image/webp',$5,$6,$7) ON CONFLICT DO NOTHING RETURNING asset_id`,[manifest.assetId,name,v.objectKey,v.sha256,v.byteSize,v.width,v.height]);if(saved.rowCount!==1||saved.rows.length!==1)return false;}
     const proof=await query(`INSERT INTO ${RECEIPTS}(actor_id,mutation_id,draft_id,asset_id,request_hash,created_at) VALUES($1,$2::uuid,$3::uuid,$4::uuid,$5,transaction_timestamp()) ON CONFLICT DO NOTHING RETURNING asset_id`,[receipt.actorId,receipt.mutationId,receipt.draftId,receipt.assetId,receipt.requestHash]);return proof.rowCount===1&&proof.rows.length===1;
    },
   };
   let result:T;
   try{result=await callback(transaction);}catch(error){active=false;if(began&&!commitAttempted){try{await client.query('ROLLBACK');}catch{/* Preserve the original operation failure. */}}throw new CallbackFailure(error);}
   active=false;commitAttempted=true;await client.query('COMMIT');return result;
  }catch(error){if(error instanceof CallbackFailure)throw error.cause;throw new OwnedCmsMediaRepositoryError();}finally{try{client.release();}catch{/* Release cannot replace transaction outcome. */}}
 }
}
