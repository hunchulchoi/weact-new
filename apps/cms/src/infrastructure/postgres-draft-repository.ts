import 'server-only';
import {OWNED_DRAFT_RESOURCES,type DraftMutationReceipt,type DraftRepositoryPort,type DraftRevision,type DraftTransaction,type OwnedCmsDraft} from '../contracts/owned-cms-draft';

export type DraftSqlResult<Row extends Record<string,unknown>=Record<string,unknown>>={rows:Row[];rowCount:number|null};
export interface DraftSqlClient{
 query<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values?:readonly unknown[]):Promise<DraftSqlResult<Row>>;
 release():void;
}
export interface DraftSqlPool{connect():Promise<DraftSqlClient>}
export class DraftRepositoryError extends Error{
 constructor(public readonly code:'DRAFT_UNIQUE_CONFLICT'|'DRAFT_STORAGE_FAILURE'){
  super('Owned draft storage operation failed');this.name='DraftRepositoryError';
 }
}

const DRAFT_TABLE='weact_cms.cms_owned_drafts';
const REVISION_TABLE='weact_cms.cms_owned_draft_revisions';
const RECEIPT_TABLE='weact_cms.cms_owned_draft_mutation_receipts';
const DRAFT_INSERT_COLUMNS='id,source,status,resource,version,author_id,title,body,created_at,updated_at';
const DRAFT_COLUMNS=`id,source,status,resource,version,author_id,title,body,
 to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS created_at,
 to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS updated_at`;
const REVISION_COLUMNS=`actor_id,mutation_id,draft_id,version,before_snapshot,after_snapshot`;
const RECEIPT_COLUMNS=`actor_id,mutation_id,operation,resource,draft_id,before_version,after_version,request_hash,draft_digest`;

function uniqueViolation(error:unknown):boolean{return !!error&&typeof error==='object'&&'code'in error&&(error as {code?:unknown}).code==='23505';}
function failStorage():never{throw new DraftRepositoryError('DRAFT_STORAGE_FAILURE');}
function failUnique():never{throw new DraftRepositoryError('DRAFT_UNIQUE_CONFLICT');}
function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value))return failStorage();return value as Record<string,unknown>;}
function requiredText(value:unknown):string{if(typeof value!=='string')return failStorage();return value;}
function safeInteger(value:unknown,nullable=false):number|null{
 if(nullable&&value===null)return null;
 const number=typeof value==='number'?value:typeof value==='string'&&/^[1-9][0-9]*$/.test(value)?Number(value):NaN;
 if(!Number.isSafeInteger(number)||number<1)return failStorage();return number;
}
function isoSecond(value:unknown):string{
 if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)&&Number.isFinite(Date.parse(value)))return value;
 if(value instanceof Date&&Number.isFinite(value.getTime()))return value.toISOString().replace(/\.\d{3}Z$/,'Z');
 return failStorage();
}
function mapDraft(value:unknown):OwnedCmsDraft{
 const row=object(value),version=safeInteger(row.version)!;
 const resource=requiredText(row.resource);
 if(row.source!=='next'||row.status!=='draft'||!OWNED_DRAFT_RESOURCES.includes(resource as OwnedCmsDraft['resource']))return failStorage();
 return {id:requiredText(row.id),source:'next',status:'draft',resource:resource as OwnedCmsDraft['resource'],version,
  authorId:requiredText(row.author_id),title:requiredText(row.title),body:requiredText(row.body),createdAt:isoSecond(row.created_at),updatedAt:isoSecond(row.updated_at)};
}
function mapSnapshot(value:unknown):OwnedCmsDraft{
 const row=object(value),version=safeInteger(row.version)!;
 const resource=requiredText(row.resource);
 if(row.source!=='next'||row.status!=='draft'||!OWNED_DRAFT_RESOURCES.includes(resource as OwnedCmsDraft['resource']))return failStorage();
 return {id:requiredText(row.id),source:'next',status:'draft',resource:resource as OwnedCmsDraft['resource'],version,
  authorId:requiredText(row.authorId),title:requiredText(row.title),body:requiredText(row.body),createdAt:isoSecond(row.createdAt),updatedAt:isoSecond(row.updatedAt)};
}
function snapshot(value:unknown):OwnedCmsDraft|null{
 if(value===null)return null;
 if(typeof value==='string'){try{return mapSnapshot(JSON.parse(value));}catch{return failStorage();}}
 return mapSnapshot(value);
}
function mapRevision(value:unknown):DraftRevision{
 const row=object(value);return {actorId:requiredText(row.actor_id),mutationId:requiredText(row.mutation_id),draftId:requiredText(row.draft_id),
  version:safeInteger(row.version)!,before:snapshot(row.before_snapshot),after:snapshot(row.after_snapshot)!};
}
function mapReceipt(value:unknown):DraftMutationReceipt{
 const row=object(value);return {actorId:requiredText(row.actor_id),mutationId:requiredText(row.mutation_id),operation:requiredText(row.operation) as DraftMutationReceipt['operation'],
  resource:requiredText(row.resource) as DraftMutationReceipt['resource'],draftId:requiredText(row.draft_id),beforeVersion:safeInteger(row.before_version,true),
  afterVersion:safeInteger(row.after_version)!,requestHash:requiredText(row.request_hash),draftDigest:requiredText(row.draft_digest)};
}
function sqlDraftValues(draft:OwnedCmsDraft):readonly unknown[]{return [draft.id,draft.source,draft.status,draft.resource,draft.version,draft.authorId,draft.title,draft.body,draft.createdAt,draft.updatedAt];}
function ensureActive(active:()=>boolean):void{if(!active())throw new DraftRepositoryError('DRAFT_STORAGE_FAILURE');}

/** PostgreSQL implementation for the new service-owned corpus; it has no WP mapping or live route. */
export class PostgresDraftRepository implements DraftRepositoryPort{
 constructor(private readonly pool:DraftSqlPool){}
 async transaction<T>(callback:(transaction:DraftTransaction)=>Promise<T>):Promise<T>{
  const client=await this.pool.connect();let began=false,commitAttempted=false;
  try{
   await client.query('BEGIN ISOLATION LEVEL READ COMMITTED');began=true;let active=true;
   const query=async<Row extends Record<string,unknown>=Record<string,unknown>>(sql:string,values:readonly unknown[]=[]):Promise<DraftSqlResult<Row>>=>{
    ensureActive(()=>active);return client.query<Row>(sql,values);
   };
   const advisory=async(namespace:string,key:string):Promise<void>=>{
    await query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',[namespace,key]);
   };
   const tx:DraftTransaction={
    async read(id){await advisory('weact.cms.draft',id);const result=await query(`SELECT ${DRAFT_COLUMNS} FROM ${DRAFT_TABLE} WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,[id]);
     if(result.rows.length===0)return null;if(result.rows.length!==1)return failStorage();return mapDraft(result.rows[0]);},
    async readRevision(actorId,mutationId){await advisory('weact.cms.mutation',JSON.stringify([actorId,mutationId]));
     const result=await query(`SELECT ${REVISION_COLUMNS} FROM ${REVISION_TABLE} WHERE actor_id = $1 AND mutation_id = $2 FOR UPDATE`,[actorId,mutationId]);
     if(result.rows.length===0)return null;if(result.rows.length!==1)return failStorage();return mapRevision(result.rows[0]);},
    async readMutation(actorId,mutationId){await advisory('weact.cms.mutation',JSON.stringify([actorId,mutationId]));
     const result=await query(`SELECT ${RECEIPT_COLUMNS} FROM ${RECEIPT_TABLE} WHERE actor_id = $1 AND mutation_id = $2 FOR UPDATE`,[actorId,mutationId]);
     if(result.rows.length===0)return null;if(result.rows.length!==1)return failStorage();return mapReceipt(result.rows[0]);},
    async insert(draft){
     const result=await query(`INSERT INTO ${DRAFT_TABLE} (${DRAFT_INSERT_COLUMNS})
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::timestamptz,$10::timestamptz) ON CONFLICT (id) DO NOTHING RETURNING id`,sqlDraftValues(draft));
     return result.rowCount===1&&result.rows.length===1;
    },
    async compareAndSet(expectedVersion,draft){
     const values=[...sqlDraftValues(draft),expectedVersion];
     const result=await query(`UPDATE ${DRAFT_TABLE} SET source=$2,status=$3,resource=$4,version=$5,author_id=$6,title=$7,body=$8,created_at=$9::timestamptz,updated_at=$10::timestamptz
      WHERE id=$1 AND version=$11 AND source='next' AND status='draft' AND deleted_at IS NULL RETURNING id`,values);
     return result.rowCount===1&&result.rows.length===1;
    },
    async appendRevision(revision){
     try{await query(`INSERT INTO ${REVISION_TABLE} (draft_id,version,mutation_id,actor_id,before_snapshot,after_snapshot)
      VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb)`,[revision.draftId,revision.version,revision.mutationId,revision.actorId,
       revision.before===null?null:JSON.stringify(revision.before),JSON.stringify(revision.after)]);}
     catch(error){if(uniqueViolation(error))failUnique();throw error;}
    },
    async recordMutation(receipt){
     try{await query(`INSERT INTO ${RECEIPT_TABLE} (mutation_id,actor_id,operation,resource,draft_id,before_version,after_version,request_hash,draft_digest)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[receipt.mutationId,receipt.actorId,receipt.operation,receipt.resource,receipt.draftId,
       receipt.beforeVersion,receipt.afterVersion,receipt.requestHash,receipt.draftDigest]);}
     catch(error){if(uniqueViolation(error))failUnique();throw error;}
    },
   };
   try{
    const result=await callback(tx);active=false;commitAttempted=true;await client.query('COMMIT');return result;
   }catch(error){active=false;if(began&&!commitAttempted){try{await client.query('ROLLBACK');}catch{/* Preserve the original failure. */}}throw error;}
  }catch(error){throw error;}
  finally{try{client.release();}catch{/* A pooled connection release must not replace the transaction result. */}}
 }
}
