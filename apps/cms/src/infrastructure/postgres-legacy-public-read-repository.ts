import {CMS_ANIMAL_SORTS,cmsAnimalSort,type CmsAnimalSort} from '@/lib/cms-animal-sort';
import 'server-only';
import {createHash} from 'node:crypto';
import type {PublicRichPageReceipt} from '../contracts/public-rich-page';
import type {PublicAnimalDetail} from '../contracts/public-animal-detail';
import type {PublicAnimalGalleryMetadata} from '../contracts/public-animal-gallery';
import type {PublicContentPhotoVariant} from '../contracts/public-content-photo';
import type {PublicAnimalsPage,PublicAnimalsQuery} from '../contracts/public-animals';
import {publicRichPageValue} from '../server/public-rich-page-value';
import {publicAnimalDetailValue} from '../server/public-animal-detail-value';
import {publicContentId} from '../server/public-content-value';
import {publicAnimalsValue} from '../server/public-animals-value';
import {publicPageSlug} from '../server/public-page-value';
import {PublicContentSourceError} from '../server/public-content-error';

export type LegacyPublicSqlResult<Row extends Record<string,unknown>=Record<string,unknown>>={rows:Row[];rowCount:number|null};
export interface LegacyPublicSqlPool {query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values?:readonly unknown[]):Promise<LegacyPublicSqlResult<Row>>;}
export type LegacyPublicAnimalMediaRow={
 position:number;alt_text:string;asset_id:string;asset_version:number;source_object_key:string;
 object_key_320:string;object_key_640:string;sha256_320:string;sha256_640:string;
 width_320:number;height_320:number;width_640:number;height_640:number;
 publication_status:'published';rights_status:'authorized'|'self_created';rights_evidence:string;
};
export type LegacyPublicContentPhotoManifest={publicId:string;documentVersion:string;sourceOwner:number;sourceAttachment:number;sourceUuid:string;assetVersion:number;objectKey:string;sha256:string;width:number;height:number;byteSize:number;alt:string};
export type LegacyPublicMediaVariant='card_320'|'card_640'|'detail_960'|'detail_1600';
export type LegacyPublicMediaIdentity={owner:number;attachment:number;uuid:string;version:number;sha:string;variant:LegacyPublicMediaVariant};
export type LegacyPublicMediaManifest={sourceOwner:number;sourceAttachment:number;sourceUuid:string;assetVersion:number;objectKey:string;sha256:string;width:number;height:number;byteSize:number;alt:string};
export interface LegacyPublicPhotoRepository{contentPhoto(id:string,variant:PublicContentPhotoVariant):Promise<LegacyPublicContentPhotoManifest|null>;legacyMedia(identity:LegacyPublicMediaIdentity):Promise<LegacyPublicMediaManifest|null>}
const unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
function json(value:unknown):unknown{if(typeof value!=='string')return value;try{return JSON.parse(value) as unknown;}catch{throw unavailable();}}
function timestamp(value:unknown):string|null{
 if(value===null)return null;
 if(value instanceof Date&&Number.isFinite(value.getTime()))return value.toISOString().replace(/\.\d{3}Z$/,'Z');
 if(typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value)&&Number.isFinite(Date.parse(value)))return value;
 throw unavailable();
}
function exactRows<T extends Record<string,unknown>>(rows:T[],max=1):T[]{if(!Array.isArray(rows)||rows.length>max)throw unavailable();return rows;}

/** Imported, public-only projections. This adapter never contacts the former PHP/WordPress service. */
export class PostgresLegacyPublicReadRepository {
 constructor(private readonly pool:LegacyPublicSqlPool){}
 async page(slug:string):Promise<PublicRichPageReceipt|null>{
  if(!publicPageSlug(slug))throw new PublicContentSourceError('INVALID_REQUEST',400);
  let rows:Record<string,unknown>[];
  try{rows=(await this.pool.query(`SELECT page_slug, version, title, summary, document, omitted_media, omitted_links,
      to_char(published_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS published_at,
      to_char(modified_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS modified_at,
      publication_status
    FROM weact_cms.cms_legacy_public_pages
    WHERE page_slug = $1 AND publication_status = 'published'
      AND (published_at IS NULL OR published_at <= statement_timestamp())`,[slug])).rows;}
  catch{throw unavailable();}
  const [row]=exactRows(rows);if(!row)return null;
  try{return publicRichPageValue({page:row.page_slug,version:row.version,title:row.title,summary:row.summary,document:json(row.document),omittedMedia:row.omitted_media,omittedLinks:row.omitted_links,publishedAt:timestamp(row.published_at),modifiedAt:timestamp(row.modified_at),publication:row.publication_status},slug);}
  catch{throw unavailable();}
 }
 async animalDetail(id:string):Promise<PublicAnimalDetail|null>{
  if(!publicContentId(id))throw new PublicContentSourceError('INVALID_REQUEST',400);
  let rows:Record<string,unknown>[];
  try{rows=(await this.pool.query(`SELECT jsonb_build_object(
      'public_id', public_id::text, 'slug', slug, 'name', name, 'species_code', species_code,
      'sex', sex, 'neuter_status', neuter_status, 'breed_label', breed_label, 'size_label', size_label,
      'birth_date', CASE WHEN birth_date IS NULL THEN NULL ELSE to_char(birth_date,'YYYY-MM-DD') END,
      'birth_precision', birth_precision, 'age_months', age_months, 'weight_kg', weight_kg,
      'adoption_status', adoption_status, 'application_status', application_status,
      'adoption_changed_at', to_char(adoption_changed_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS.US'),
      'is_hall_of_fame', is_hall_of_fame,
      'can_apply', (application_status = 'open' AND adoption_status = 'available' AND adoption_application_url IS NOT NULL),
      'can_foster', (application_status = 'open' AND adoption_status = 'available' AND foster_application_url IS NOT NULL),
      'health_text', health_text, 'personality_text', personality_text, 'care_notes', care_notes,
      'rescue_background', rescue_background,
      'rescue_date', CASE WHEN rescue_date IS NULL THEN NULL ELSE to_char(rescue_date,'YYYY-MM-DD') END,
      'rescue_location', rescue_location, 'rescue_project', rescue_project,
      'related_contents', related_contents, 'videos', videos, 'gallery', '[]'::jsonb
    ) || CASE WHEN application_status = 'open' AND adoption_status = 'available' AND adoption_application_url IS NOT NULL
      THEN jsonb_build_object('adoption_application_url', adoption_application_url) ELSE '{}'::jsonb END
      || CASE WHEN application_status = 'open' AND adoption_status = 'available' AND foster_application_url IS NOT NULL
      THEN jsonb_build_object('foster_application_url', foster_application_url) ELSE '{}'::jsonb END AS payload
    FROM weact_cms.cms_legacy_public_animals
    WHERE public_id = $1::uuid AND publication_status = 'published'`,[id])).rows;}
  catch{throw unavailable();}
  const [row]=exactRows(rows);if(!row)return null;
  try{return publicAnimalDetailValue(json(row.payload),id);}catch{throw unavailable();}
 }
 /** Reads the imported, canonical public catalogue. Only explicitly published
  * rows participate; a missing identity/publication import therefore returns
  * an empty result instead of falling back to the retired WordPress endpoint.
  */
 async animals(query:PublicAnimalsQuery,sort:CmsAnimalSort='name_asc'):Promise<PublicAnimalsPage>{
  const order=CMS_ANIMAL_SORTS[cmsAnimalSort(sort)];
  const offset=(query.page-1)*24,conditions=["publication_status = 'published'"];
  const values:unknown[]=[];
  const add=(sql:string,value:unknown)=>{values.push(value);conditions.push(sql.replace('?',`$${values.length}`));};
  if(query.tab==='honorary')conditions.push('is_hall_of_fame = true');
  else if(query.tab==='adopted')conditions.push("is_hall_of_fame = false AND adoption_status = 'adopted'");
  else if(query.tab==='available')conditions.push("is_hall_of_fame = false AND adoption_status = 'available' AND application_status = 'open'");
  else conditions.push("is_hall_of_fame = false AND adoption_status = 'available' AND application_status <> 'open'");
  if(query.q!=='')add("name ILIKE ? ESCAPE E'\\\\'",`%${query.q.replace(/[\\%_]/g,'\\$&')}%`);
  if(query.species!==null)add('species_code = ?',query.species);
  if(query.sex!==null)add('sex = ?',query.sex);
  if(query.minAge!==null)add('age_months >= ?',query.minAge);
  if(query.maxAge!==null)add('age_months <= ?',query.maxAge);
  if(query.minWeight!==null)add('weight_kg >= ?',query.minWeight);
  if(query.maxWeight!==null)add('weight_kg <= ?',query.maxWeight);
  const where=conditions.join(' AND '),filterValues=[...values],offsetParam=values.length+1,limitParam=values.length+2;
  let row:Record<string,unknown>|undefined;
  try{
   const result=await this.pool.query(`WITH filtered AS MATERIALIZED (
      SELECT public_id,source_animal_id,slug,name,species_code,sex,neuter_status,breed_label,size_label,
        birth_date,birth_precision,age_months,weight_kg,adoption_status,application_status,is_hall_of_fame,
        health_text,personality_text,care_notes,rescue_background,rescue_date,rescue_location,rescue_project,
        adoption_changed_at,videos
      FROM weact_cms.cms_legacy_public_animals WHERE ${where}
    ), page AS (
      SELECT * FROM filtered ORDER BY ${order} LIMIT $${limitParam} OFFSET $${offsetParam}
    )
    SELECT (SELECT count(*)::int FROM filtered) AS total,
      COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'public_id',public_id::text,'slug',slug,'name',name,'species_code',species_code,'sex',sex,
        'neuter_status',neuter_status,'breed_label',breed_label,'size_label',size_label,
        'birth_date',CASE WHEN birth_date IS NULL THEN NULL ELSE to_char(birth_date,'YYYY-MM-DD') END,
        'birth_precision',birth_precision,'age_months',age_months,'weight_kg',weight_kg,
        'adoption_status',adoption_status,'application_status',application_status,
        'is_hall_of_fame',is_hall_of_fame,'health_text',health_text,'personality_text',personality_text,
        'care_notes',care_notes,'rescue_background',rescue_background,
        'rescue_date',CASE WHEN rescue_date IS NULL THEN NULL ELSE to_char(rescue_date,'YYYY-MM-DD') END,
        'rescue_location',rescue_location,'rescue_project',rescue_project,
        'adoption_changed_at',to_char(adoption_changed_at AT TIME ZONE 'UTC','YYYY-MM-DD HH24:MI:SS.US'),
        'can_apply',false,'can_foster',false,'videos',videos,'gallery','[]'::jsonb
      ) ORDER BY ${order}) FROM page),'[]'::jsonb) AS items`,[...filterValues,offset,24]);
   row=result.rows[0];
  }catch{throw unavailable();}
  if(!row)throw unavailable();
  const items=json(row.items),total=Number(row.total);
  try{
   if(!Number.isSafeInteger(total)||total<0||!Array.isArray(items))throw unavailable();
   const page=publicAnimalsValue({items,total,offset,has_more:offset+items.length<total},query);
   return page;
  }catch{throw unavailable();}
 }
 private async animalMedia(id:string):Promise<{rows:LegacyPublicAnimalMediaRow[];galleryVersion:string}|null>{
  if(!publicContentId(id))throw new PublicContentSourceError('INVALID_REQUEST',400);
  let rows:Record<string,unknown>[];
  try{rows=(await this.pool.query(`SELECT a.public_id::text AS owner_id,
      m.position, m.alt_text, m.asset_id::text AS asset_id, m.asset_version,
      m.source_object_key, m.object_key_320, m.object_key_640, m.sha256_320, m.sha256_640,
      m.width_320, m.height_320, m.width_640, m.height_640,
      m.publication_status, m.rights_status, m.rights_evidence
    FROM weact_cms.cms_legacy_public_animals AS a
    LEFT JOIN weact_cms.cms_legacy_public_animal_media AS m ON m.public_id = a.public_id
      AND m.publication_status = 'published'
      AND m.rights_status IN ('authorized','self_created') AND m.rights_evidence IS NOT NULL
    WHERE a.public_id = $1::uuid AND a.publication_status = 'published'
    ORDER BY m.position ASC`,[id])).rows;}
  catch{throw unavailable();}
  if(rows.length>40)throw unavailable();
  try{
   if(rows.length===0)return null;
   if(rows.some(row=>row.owner_id!==id))throw unavailable();
   const media=rows.filter(row=>row.position!==null) as unknown as LegacyPublicAnimalMediaRow[];
   if(media.some(row=>row.publication_status!=='published'||!['authorized','self_created'].includes(row.rights_status)||typeof row.rights_evidence!=='string'||row.rights_evidence.length===0))throw unavailable();
   const photos=media.map((row,position)=>{
    if(row.position!==position)throw unavailable();
    const width=Number(row.width_640),height=Number(row.height_640),alt=row.alt_text;
    if(!Number.isSafeInteger(width)||!Number.isSafeInteger(height)||typeof alt!=='string')throw unavailable();
    return {position,alt,width,height};
   });
   const galleryVersion=createHash('sha256').update(JSON.stringify(media)).digest('hex');
   return {rows:media,galleryVersion};
  }catch{throw unavailable();}
 }
 async animalGallery(id:string):Promise<PublicAnimalGalleryMetadata|null>{
  const current=await this.animalMedia(id);if(!current)return null;
  return {publicId:id,galleryVersion:current.galleryVersion,photos:current.rows.map(row=>({position:row.position,alt:row.alt_text,width:Number(row.width_640),height:Number(row.height_640)}))};
 }
 async animalPhoto(id:string,position:number,variant:'card_320'|'card_640',galleryVersion?:string):Promise<{objectKey:string;sha256:string;width:number;height:number;alt:string}|null>{
  if(!Number.isSafeInteger(position)||position<0||position>39)throw new PublicContentSourceError('INVALID_REQUEST',400);
  const current=await this.animalMedia(id);if(!current)return null;
  if(galleryVersion!==undefined&&galleryVersion!==current.galleryVersion)throw new PublicContentSourceError('CONFLICT',409);
  const row=current.rows[position];if(!row)return null;
  return variant==='card_320'
   ?{objectKey:row.object_key_320,sha256:row.sha256_320,width:Number(row.width_320),height:Number(row.height_320),alt:row.alt_text}
   :{objectKey:row.object_key_640,sha256:row.sha256_640,width:Number(row.width_640),height:Number(row.height_640),alt:row.alt_text};
 }
 async contentPhoto(id:string,variant:PublicContentPhotoVariant,ordinal?:number):Promise<LegacyPublicContentPhotoManifest|null>{
  if(ordinal!==undefined&&(!Number.isSafeInteger(ordinal)||ordinal<0||ordinal>9999))throw new PublicContentSourceError('INVALID_REQUEST',400);
  if(!publicContentId(id)||!['card_320','card_640'].includes(variant))throw new PublicContentSourceError('INVALID_REQUEST',400);
  const fields=variant==='card_320'?['object_key_320','sha256_320','width_320','height_320','byte_size_320']:['object_key_640','sha256_640','width_640','height_640','byte_size_640'];
  let rows:Record<string,unknown>[];
  try{rows=(await this.pool.query(`SELECT c.content_id::text AS public_id,c.projection_sha256 AS document_version,
      m.source_owner_id,m.source_attachment_id,m.source_asset_uuid::text AS source_uuid,m.asset_version,
      m.${fields[0]} AS object_key,m.${fields[1]} AS sha256,m.${fields[2]} AS width,m.${fields[3]} AS height,m.${fields[4]} AS byte_size,m.alt_text AS alt
    FROM weact_cms.cms_legacy_content_catalog AS c
    JOIN weact_cms.cms_legacy_public_content_media AS m ON m.content_id=c.content_id
    WHERE c.content_id=$1::uuid AND c.publication_status='published'
      AND (c.published_at IS NULL OR c.published_at<=statement_timestamp())
      AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_publications owned WHERE owned.content_id=c.content_id)
      AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_drafts draft WHERE draft.id=c.content_id AND draft.source='next')
      AND m.document_version=c.projection_sha256
      AND m.reference_ordinal < jsonb_array_length(c.media_references)
      AND m.source_reference=(c.media_references -> m.reference_ordinal)
      AND m.publication_status='published' AND m.rights_status <> 'rejected'
    AND ($2::integer IS NULL OR m.reference_ordinal=$2)
    ORDER BY m.reference_ordinal LIMIT 1`,[id,ordinal??null])).rows;}
  catch{throw unavailable();}
  const [row]=exactRows(rows);if(!row)return null;
  const result:LegacyPublicContentPhotoManifest={publicId:row.public_id as string,documentVersion:row.document_version as string,sourceOwner:Number(row.source_owner_id),sourceAttachment:Number(row.source_attachment_id),sourceUuid:row.source_uuid as string,assetVersion:Number(row.asset_version),objectKey:row.object_key as string,sha256:row.sha256 as string,width:Number(row.width),height:Number(row.height),byteSize:Number(row.byte_size),alt:row.alt as string};
  if(result.publicId!==id||!/^sha256:[a-f0-9]{64}$/.test(result.documentVersion)||!Number.isSafeInteger(result.sourceOwner)||result.sourceOwner<1||!Number.isSafeInteger(result.sourceAttachment)||result.sourceAttachment<1||!publicContentId(result.sourceUuid)||!Number.isSafeInteger(result.assetVersion)||result.assetVersion<1||typeof result.objectKey!=='string'||!result.objectKey.startsWith('weact-new/')||result.objectKey.length>1024||result.objectKey.split('/').some(part=>!part||part==='.'||part==='..')||/[\\\u0000-\u0020\u007f?#%]/.test(result.objectKey)||typeof result.sha256!=='string'||!/^[a-f0-9]{64}$/.test(result.sha256)||!Number.isSafeInteger(result.width)||result.width<1||result.width>(variant==='card_320'?320:640)||!Number.isSafeInteger(result.height)||result.height<1||result.height>40000||result.width*result.height>40000000||!Number.isSafeInteger(result.byteSize)||result.byteSize<12||result.byteSize>20*1024*1024||typeof result.alt!=='string'||!result.alt.isWellFormed()||[...result.alt].length>500||Buffer.byteLength(result.alt)>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(result.alt))throw unavailable();
  return result;
 }
 async legacyMedia(identity:LegacyPublicMediaIdentity):Promise<LegacyPublicMediaManifest|null>{
  const {owner,attachment,uuid,version,sha,variant}=identity;
  if(!Number.isSafeInteger(owner)||owner<0||owner>Number.MAX_SAFE_INTEGER||!Number.isSafeInteger(attachment)||attachment<1||!publicContentId(uuid)||!Number.isSafeInteger(version)||version<1||!/^[a-f0-9]{64}$/.test(sha)||!['card_320','card_640','detail_960','detail_1600'].includes(variant))throw new PublicContentSourceError('INVALID_REQUEST',400);
  const fields:Record<LegacyPublicMediaVariant,readonly[string,string,string,string,string]>={
   card_320:['object_key_320','sha256_320','width_320','height_320','byte_size_320'],
   card_640:['object_key_640','sha256_640','width_640','height_640','byte_size_640'],
   detail_960:['object_key_960','sha256_960','width_960','height_960','byte_size_960'],
   detail_1600:['object_key_1600','sha256_1600','width_1600','height_1600','byte_size_1600'],
  };
  const selected=fields[variant];let rows:Record<string,unknown>[];
  try{rows=(await this.pool.query(`SELECT m.source_owner_id,m.source_attachment_id,m.source_asset_uuid::text AS source_uuid,m.asset_version,
      m.${selected[0]} AS object_key,m.${selected[1]} AS sha256,m.${selected[2]} AS width,m.${selected[3]} AS height,m.${selected[4]} AS byte_size,min(m.alt_text) AS alt
    FROM weact_cms.cms_legacy_public_content_media AS m
    JOIN weact_cms.cms_legacy_content_catalog AS c ON c.content_id=m.content_id
    WHERE ($1::bigint=0 OR m.source_owner_id=$1) AND m.source_attachment_id=$2 AND m.source_asset_uuid=$3::uuid AND m.asset_version=$4 AND m.${selected[1]}=$5
      AND c.publication_status='published' AND (c.published_at IS NULL OR c.published_at<=statement_timestamp())
      AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_publications owned WHERE owned.content_id=c.content_id)
      AND NOT EXISTS (SELECT 1 FROM weact_cms.cms_owned_drafts draft WHERE draft.id=c.content_id AND draft.source='next')
      AND m.document_version=c.projection_sha256 AND m.reference_ordinal < jsonb_array_length(c.media_references)
      AND m.source_reference=(c.media_references -> m.reference_ordinal)
      AND m.publication_status='published' AND m.rights_status <> 'rejected'
    GROUP BY m.source_owner_id,m.source_attachment_id,m.source_asset_uuid,m.asset_version,m.${selected[0]},m.${selected[1]},m.${selected[2]},m.${selected[3]},m.${selected[4]}
    LIMIT 2`,[owner,attachment,uuid,version,sha])).rows;}
  catch{throw unavailable();}
  const [row]=exactRows(rows);if(!row)return null;
  const result:LegacyPublicMediaManifest={sourceOwner:Number(row.source_owner_id),sourceAttachment:Number(row.source_attachment_id),sourceUuid:row.source_uuid as string,assetVersion:Number(row.asset_version),objectKey:row.object_key as string,sha256:row.sha256 as string,width:Number(row.width),height:Number(row.height),byteSize:Number(row.byte_size),alt:row.alt as string};
  const maxWidth=variant==='card_320'?320:variant==='card_640'?640:variant==='detail_960'?960:1600;
  const invalidOwner=!Number.isSafeInteger(result.sourceOwner)||result.sourceOwner<1||(owner!==0&&result.sourceOwner!==owner);
  const invalidIdentity=result.sourceAttachment!==attachment||result.sourceUuid!==uuid||result.assetVersion!==version;
  const invalidKey=typeof result.objectKey!=='string'||!result.objectKey.startsWith('weact-new/')||result.objectKey.length>1024||result.objectKey.split('/').some(part=>!part||part==='.'||part==='..')||/[\\\u0000-\u0020\u007f?#%]/.test(result.objectKey);
  const invalidImage=result.sha256!==sha||!Number.isSafeInteger(result.width)||result.width<1||result.width>maxWidth||!Number.isSafeInteger(result.height)||result.height<1||result.height>40000||result.width*result.height>40000000;
  const invalidSize=!Number.isSafeInteger(result.byteSize)||result.byteSize<12||result.byteSize>20*1024*1024;
  const invalidAlt=typeof result.alt!=='string'||!result.alt.isWellFormed()||[...result.alt].length>500||Buffer.byteLength(result.alt)>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(result.alt);
  if(invalidOwner||invalidIdentity||invalidKey||invalidImage||invalidSize||invalidAlt)throw unavailable();
  return result;
 }
}
