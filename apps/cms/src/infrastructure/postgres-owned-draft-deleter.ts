import 'server-only';
import type {DraftSqlPool} from './postgres-draft-repository';
import type {DraftAuthority} from '@/contracts/owned-cms-draft';
export class DraftDeletionError extends Error{
 constructor(public readonly status:number,public readonly code:string){super('Draft deletion failed');}
}
/** Mark owner-only drafts deleted while retaining revision and media records. */
export async function deleteOwnedDraft(pool:DraftSqlPool,input:{id:string;resource:string;version:number},authorize:()=>Promise<DraftAuthority|null>){
 const principal=await authorize();if(!principal)throw new DraftDeletionError(403,'FORBIDDEN');
 const client=await pool.connect();let committed=false;
 const current=async()=>{const next=await authorize();if(!next||next.actorId!==principal.actorId||next.version!==principal.version)throw new DraftDeletionError(403,'FORBIDDEN');};
 try{
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',['weact.cms.draft',input.id]);
  const rows=(await client.query(`SELECT author_id,resource,version FROM weact_cms.cms_owned_drafts WHERE id=$1::uuid AND source='next' AND deleted_at IS NULL FOR UPDATE`,[input.id])).rows;
  const row=rows[0];if(rows.length!==1||!row||row.author_id!==principal.actorId||row.resource!==input.resource)throw new DraftDeletionError(404,'NOT_FOUND');
  if(Number(row.version)!==input.version)throw new DraftDeletionError(409,'CONFLICT');
  const publication=(await client.query('SELECT status FROM weact_cms.cms_owned_publications WHERE content_id=$1::uuid FOR UPDATE',[input.id])).rows;
  if(publication.some(p=>p.status==='published'))throw new DraftDeletionError(409,'PUBLICATION_ACTIVE');
  await current();
  const result=await client.query(`UPDATE weact_cms.cms_owned_drafts SET deleted_at=statement_timestamp(),updated_at=date_trunc('second',statement_timestamp()),version=version+1 WHERE id=$1::uuid AND version=$2 AND deleted_at IS NULL RETURNING id`,[input.id,input.version]);
  if(result.rows.length!==1)throw new DraftDeletionError(409,'CONFLICT');
  await current();await client.query('COMMIT');committed=true;
  return {id:input.id,deleted:true};
 }finally{if(!committed)await client.query('ROLLBACK').catch(()=>{});client.release();}
}
