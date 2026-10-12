import 'server-only';
import {createHash} from 'node:crypto';
import type {DomainAnimalFilters} from '../contracts/domain-animals';
import type {AnimalNameMutationInput} from '../contracts/domain-animal-mutation';
import type {AnimalStateMutationInput} from '../contracts/domain-animal-state';

export interface AnimalManagementSqlClient {
 query(sql:string,values?:readonly unknown[]):Promise<{rows:Record<string,unknown>[];rowCount:number|null}>;
 release():void;
}
export interface AnimalManagementSqlPool {
 query(sql:string,values?:readonly unknown[]):Promise<{rows:Record<string,unknown>[];rowCount:number|null}>;
 connect():Promise<AnimalManagementSqlClient>;
}
export class AnimalManagementRepositoryError extends Error {
 constructor(public readonly code:'CONFLICT'|'NOT_FOUND'|'SOURCE_UNAVAILABLE'){
  super('CMS animal storage operation failed');this.name='AnimalManagementRepositoryError';
 }
}
const SELECT=`public_id::text AS id,version,name,species_code AS species,sex,protection_status AS protection,
 adoption_status AS adoption,application_status AS application,publication_status AS publication,
 (publication_status='published' AND protection_status='in_care') AS "isPublic",
 CASE WHEN publication_status='published' AND protection_status='in_care' THEN
  CASE WHEN is_hall_of_fame THEN 'honorary' WHEN adoption_status='adopted' THEN 'adopted'
   WHEN application_status='open' THEN 'available' ELSE 'preparing' END ELSE NULL END AS "publicTab",
 to_char(modified_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "updatedAt",
 false AS "canEdit",
 jsonb_build_object('breed',breed_label,'size',size_label,'birthDate',birth_date::text,
  'rescueDate',rescue_date::text,'rescueLocation',rescue_location,'rescueProject',rescue_project,
  'health',health_text,'personality',personality_text,'care',care_notes,'rescueBackground',rescue_background) AS notes`;
const ORDER=`ORDER BY name COLLATE "C",source_animal_id`;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
function fail(code:'CONFLICT'|'NOT_FOUND'|'SOURCE_UNAVAILABLE'):never{throw new AnimalManagementRepositoryError(code);}
function checked(result:unknown,max:number):Record<string,unknown>[] {
 if(!result||typeof result!=='object'||!Array.isArray((result as {rows?:unknown}).rows)
  ||!Number.isInteger((result as {rowCount?:unknown}).rowCount)
  ||(result as {rowCount:number}).rowCount!==(result as {rows:unknown[]}).rows.length
  ||(result as {rows:unknown[]}).rows.length>max)fail('SOURCE_UNAVAILABLE');
 return (result as {rows:Record<string,unknown>[]}).rows;
}
function hash(value:unknown){return 'sha256:'+createHash('sha256').update(JSON.stringify(value)).digest('hex');}
function text(value:unknown):string {if(typeof value!=='string')fail('SOURCE_UNAVAILABLE');return value;}
function version(value:unknown):number {const number=Number(value);if(!Number.isSafeInteger(number)||number<1||number>=Number.MAX_SAFE_INTEGER)fail('SOURCE_UNAVAILABLE');return number;}
function countValue(value:unknown):number {if(typeof value!=='string'||!/^\d{1,7}$/.test(value))fail('SOURCE_UNAVAILABLE');const number=Number(value);if(!Number.isSafeInteger(number)||number>1000000)fail('SOURCE_UNAVAILABLE');return number;}
function sourceTime(value:unknown):string {if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value.replace('Z','.000Z'))fail('SOURCE_UNAVAILABLE');return value;}
function filterSql(filters:DomainAnimalFilters){
 const q='%'+filters.q.replace(/[\\%_]/g,'\\$&')+'%';
 const conditions=[`name ILIKE $1 ESCAPE E'\\\\'`,`($2::text IS NULL OR protection_status=$2)`,`($3::text IS NULL OR adoption_status=$3)`,`($4::text IS NULL OR application_status=$4)`,`($5::text IS NULL OR publication_status=$5)`,
  `($6::text IS NULL OR (publication_status='published' AND protection_status='in_care' AND CASE WHEN is_hall_of_fame THEN 'honorary' WHEN adoption_status='adopted' THEN 'adopted' WHEN application_status='open' THEN 'available' ELSE 'preparing' END=$6))`];
 return {where:conditions.join(' AND '),values:[q,filters.protection||null,filters.adoption||null,filters.application||null,filters.publication||null,filters.publicTab||null]};
}
async function rollback(client:AnimalManagementSqlClient){try{await client.query('ROLLBACK');}catch{/* Preserve the original database failure. */}}

/** Native staff management over imported records; `public_id` remains the durable animal identity. */
export class PostgresAnimalManagementRepository {
 constructor(private readonly pool:AnimalManagementSqlPool){}
 async dashboardSummary():Promise<{status:'ready';counts:{total:number;inCare:number;adopted:number;underReview:number;recruiting:number};latestModifiedAt:string}|{status:'not_imported'}> {
  const client=await this.pool.connect();let active=false;
  try{
   await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');active=true;
   await client.query("SET LOCAL statement_timeout = '2000ms'");
   const rows=checked(await client.query(`SELECT count(*)::text AS total,
    count(*) FILTER (WHERE protection_status='in_care')::text AS in_care,
    count(*) FILTER (WHERE adoption_status='adopted')::text AS adopted,
    count(*) FILTER (WHERE application_status='under_review')::text AS under_review,
    count(*) FILTER (WHERE publication_status='published' AND protection_status='in_care' AND adoption_status='available' AND application_status='open')::text AS recruiting,
    to_char(max(modified_at) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS latest_modified_at
    FROM weact_cms.cms_legacy_public_animals`),1);
   if(rows.length!==1)fail('SOURCE_UNAVAILABLE');const row=rows[0]!;
   const total=countValue(row.total),inCare=countValue(row.in_care),adopted=countValue(row.adopted),underReview=countValue(row.under_review),recruiting=countValue(row.recruiting);
   if([inCare,adopted,underReview,recruiting].some(value=>value>total))fail('SOURCE_UNAVAILABLE');
   let result:{status:'ready';counts:{total:number;inCare:number;adopted:number;underReview:number;recruiting:number};latestModifiedAt:string}|{status:'not_imported'};
   if(total===0){if(inCare!==0||adopted!==0||underReview!==0||recruiting!==0||row.latest_modified_at!==null)fail('SOURCE_UNAVAILABLE');result={status:'not_imported'};}
   else result={status:'ready',counts:{total,inCare,adopted,underReview,recruiting},latestModifiedAt:sourceTime(row.latest_modified_at)};
   await client.query('COMMIT');active=false;return result;
  }catch(error){if(active)await rollback(client);if(error instanceof AnimalManagementRepositoryError)throw error;fail('SOURCE_UNAVAILABLE');}
  finally{client.release();}
 }
 async list(filters:DomainAnimalFilters):Promise<{total:number;items:Record<string,unknown>[]}> {
  const client=await this.pool.connect();let active=false;
  try{
   await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');active=true;
   await client.query("SET LOCAL statement_timeout = '2000ms'");
   const {where,values}=filterSql(filters);
   const counts=checked(await client.query(`SELECT count(*)::text AS total FROM weact_cms.cms_legacy_public_animals WHERE ${where}`,values),1);
   if(counts.length!==1)fail('SOURCE_UNAVAILABLE');const total=Number(counts[0]!.total);
   if(!Number.isSafeInteger(total)||total<0||total>1000000)fail('SOURCE_UNAVAILABLE');
   const items=checked(await client.query(`SELECT ${SELECT} FROM weact_cms.cms_legacy_public_animals WHERE ${where} ${ORDER} LIMIT 24 OFFSET $7`,[...values,filters.offset]),24);
   await client.query('COMMIT');active=false;return {total,items};
  }catch(error){if(active)await rollback(client);if(error instanceof AnimalManagementRepositoryError)throw error;fail('SOURCE_UNAVAILABLE');}
  finally{client.release();}
 }
 async detail(id:string):Promise<Record<string,unknown>|null> {
  if(!uuid.test(id))fail('SOURCE_UNAVAILABLE');const client=await this.pool.connect();
  try{
   await client.query("SET statement_timeout = '2000ms'");
   const rows=checked(await client.query(`SELECT ${SELECT} FROM weact_cms.cms_legacy_public_animals WHERE public_id=$1::uuid LIMIT 2`,[id]),2);
   if(rows.length>1)fail('SOURCE_UNAVAILABLE');return rows[0]??null;
  }catch(error){if(error instanceof AnimalManagementRepositoryError)throw error;fail('SOURCE_UNAVAILABLE');}
  finally{client.release();}
 }
 async history(id:string,expectedVersion:number):Promise<{id:string;version:number;items:Record<string,unknown>[]}|null> {
  if(!uuid.test(id))fail('SOURCE_UNAVAILABLE');const client=await this.pool.connect();let active=false;
  try{
   await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');active=true;await client.query("SET LOCAL statement_timeout = '2000ms'");
   const owner=checked(await client.query(`SELECT version FROM weact_cms.cms_legacy_public_animals WHERE public_id=$1::uuid LIMIT 2`,[id]),2);
   if(owner.length===0){await client.query('COMMIT');active=false;return null;}if(owner.length!==1)fail('SOURCE_UNAVAILABLE');
   if(version(owner[0]!.version)!==expectedVersion)fail('CONFLICT');
   const items=checked(await client.query(`SELECT axis,from_value AS "from",to_value AS "to",reason,
    to_char(occurred_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "occurredAt"
    FROM weact_cms.cms_owned_animal_state_events WHERE animal_id=$1::uuid ORDER BY occurred_at DESC,id DESC LIMIT 50`,[id]),50);
   await client.query('COMMIT');active=false;return {id,version:expectedVersion,items};
  }catch(error){if(active)await rollback(client);if(error instanceof AnimalManagementRepositoryError)throw error;fail('SOURCE_UNAVAILABLE');}
  finally{client.release();}
 }
 async saveName(input:{actorId:string;id:string;version:number;name:string;mutationId:string}):Promise<Record<string,unknown>> {
  if(!uuid.test(input.id)||!uuid.test(input.mutationId))fail('SOURCE_UNAVAILABLE');const client=await this.pool.connect();let active=false;
  const requestHash=hash({operation:'name',id:input.id,version:input.version,name:input.name});
  try{
   await client.query('BEGIN');active=true;await client.query("SET LOCAL statement_timeout = '2000ms'");
   const receipt=checked(await client.query(`SELECT animal_id::text AS id,operation,before_version,after_version,request_hash
    FROM weact_cms.cms_owned_animal_mutation_receipts WHERE actor_id=$1 COLLATE "C" AND mutation_id=$2::uuid LIMIT 2`,[input.actorId,input.mutationId]),2);
   if(receipt.length){const saved=await this.replay(client,receipt[0]!,input.actorId,input.id,'name',input.version,requestHash);await client.query('COMMIT');active=false;return saved;}
   const current=checked(await client.query(`SELECT version,name FROM weact_cms.cms_legacy_public_animals WHERE public_id=$1::uuid FOR UPDATE`,[input.id]),1);
   if(current.length===0)fail('NOT_FOUND');if(version(current[0]!.version)!==input.version||text(current[0]!.name)===input.name)fail('CONFLICT');
   const changed=checked(await client.query(`UPDATE weact_cms.cms_legacy_public_animals SET name=$4,version=version+1,modified_at=statement_timestamp(),updated_by=$3
    WHERE public_id=$1::uuid AND version=$2 RETURNING ${SELECT}`,[input.id,input.version,input.actorId,input.name]),1);
   if(changed.length!==1)fail('CONFLICT');
   await this.receipt(client,input.actorId,input.mutationId,input.id,'name',input.version,input.version+1,requestHash);
   await client.query('COMMIT');active=false;return changed[0]!;
  }catch(error){if(active)await rollback(client);if(error instanceof AnimalManagementRepositoryError)throw error;fail('SOURCE_UNAVAILABLE');}
  finally{client.release();}
 }
 async saveState(input:{actorId:string;id:string;mutation:AnimalStateMutationInput}):Promise<Record<string,unknown>> {
  const value=input.mutation;if(value.axis!=='adoption'&&value.axis!=='application')fail('SOURCE_UNAVAILABLE');const axis=value.axis;
  if(!uuid.test(input.id)||!uuid.test(value.mutationId))fail('SOURCE_UNAVAILABLE');const client=await this.pool.connect();let active=false;
  const requestHash=hash({operation:'state',id:input.id,...value});
  try{
   await client.query('BEGIN');active=true;await client.query("SET LOCAL statement_timeout = '2000ms'");
   const receipt=checked(await client.query(`SELECT animal_id::text AS id,operation,before_version,after_version,request_hash
    FROM weact_cms.cms_owned_animal_mutation_receipts WHERE actor_id=$1 COLLATE "C" AND mutation_id=$2::uuid LIMIT 2`,[input.actorId,value.mutationId]),2);
   if(receipt.length){const saved=await this.replay(client,receipt[0]!,input.actorId,input.id,'state',value.version,requestHash);await client.query('COMMIT');active=false;return saved;}
   const current=checked(await client.query(`SELECT version,adoption_status,application_status FROM weact_cms.cms_legacy_public_animals WHERE public_id=$1::uuid FOR UPDATE`,[input.id]),1);
   if(current.length===0)fail('NOT_FOUND');const currentVersion=version(current[0]!.version);if(currentVersion!==value.version)fail('CONFLICT');
   const before={adoption:text(current[0]!.adoption_status),application:text(current[0]!.application_status)};
   const after={...before};if(axis==='adoption'){after.adoption=value.value;if(value.value==='adopted')after.application='closed';}else after.application=value.value;
   if(before[axis]===after[axis])fail('CONFLICT');
   const changed=checked(await client.query(`UPDATE weact_cms.cms_legacy_public_animals SET adoption_status=$3,application_status=$4,version=version+1,
    adoption_changed_at=CASE WHEN $5='adoption' THEN statement_timestamp() ELSE adoption_changed_at END,
    modified_at=statement_timestamp(),updated_by=$2 WHERE public_id=$1::uuid AND version=$6 RETURNING ${SELECT}`,
    [input.id,input.actorId,after.adoption,after.application,axis,currentVersion]),1);
   if(changed.length!==1)fail('CONFLICT');
   const events:[string,string,string][]=[];if(before.adoption!==after.adoption)events.push(['adoption',before.adoption,after.adoption]);if(before.application!==after.application)events.push(['application',before.application,after.application]);
   for(const [axis,from,to] of events)await client.query(`INSERT INTO weact_cms.cms_owned_animal_state_events(animal_id,version,axis,from_value,to_value,reason,actor_id,mutation_id,occurred_at)
    VALUES($1::uuid,$2,$3,$4,$5,$6,$7,$8::uuid,statement_timestamp())`,[input.id,currentVersion+1,axis,from,to,value.reason,input.actorId,value.mutationId]);
   await this.receipt(client,input.actorId,value.mutationId,input.id,'state',value.version,value.version+1,requestHash);
   await client.query('COMMIT');active=false;return changed[0]!;
  }catch(error){if(active)await rollback(client);if(error instanceof AnimalManagementRepositoryError)throw error;fail('SOURCE_UNAVAILABLE');}
  finally{client.release();}
 }
 private async replay(client:AnimalManagementSqlClient,receipt:Record<string,unknown>,actorId:string,id:string,operation:'name'|'state',beforeVersion:number,requestHash:string){
  if(receipt.id!==id||receipt.operation!==operation||Number(receipt.before_version)!==beforeVersion||receipt.request_hash!==requestHash)fail('CONFLICT');
  const current=checked(await client.query(`SELECT ${SELECT} FROM weact_cms.cms_legacy_public_animals WHERE public_id=$1::uuid LIMIT 2`,[id]),2);
  if(current.length!==1||version(current[0]!.version)!==Number(receipt.after_version))fail('CONFLICT');return current[0]!;
 }
 private async receipt(client:AnimalManagementSqlClient,actorId:string,mutationId:string,id:string,operation:'name'|'state',beforeVersion:number,afterVersion:number,requestHash:string){
  const inserted=checked(await client.query(`INSERT INTO weact_cms.cms_owned_animal_mutation_receipts(actor_id,mutation_id,animal_id,operation,before_version,after_version,request_hash,created_at)
   VALUES($1,$2::uuid,$3::uuid,$4,$5,$6,$7,statement_timestamp()) ON CONFLICT(actor_id,mutation_id) DO NOTHING RETURNING mutation_id`,[actorId,mutationId,id,operation,beforeVersion,afterVersion,requestHash]),1);
  if(inserted.length!==1)fail('CONFLICT');
 }
}
