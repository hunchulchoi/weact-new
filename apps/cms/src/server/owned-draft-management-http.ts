import 'server-only';
import {ownedCmsRequestUrl} from './owned-cms-origin';
import {cmsSourceJson} from './cms-source-json';
import type {PoolClient} from 'pg';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';
import {ownedCmsSessionRuntime} from './owned-cms-session-runtime';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {publicSiteOrigin} from './public-site-origin';
import {CmsSessionError} from '../application/cms-session-resolver';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',Vary:'Cookie'};
class Failure extends Error{constructor(readonly status:number,readonly code:string){super(code);}}
export async function ownedDraftManagementRequest(request:Request,id:string,kind:'rights'|'metadata'):Promise<Response>{
 let client:PoolClient|undefined;
 try{
  const url=ownedCmsRequestUrl(request,publicSiteOrigin());if(!url||url.pathname!==`/api/cms/owned-drafts/${id}/${kind}`||url.search)throw new Failure(400,'INVALID_REQUEST');
  if(!UUID.test(id))throw new Failure(400,'INVALID_REQUEST');
  if(!['GET','POST'].includes(request.method))throw new Failure(405,'METHOD_NOT_ALLOWED');
  if(request.method==='POST'&&(request.headers.get('origin')!==publicSiteOrigin()||request.headers.get('sec-fetch-site')==='cross-site'))throw new Failure(403,'ORIGIN_FORBIDDEN');
  if(request.method==='POST'&&request.headers.get('content-type')?.split(';')[0]?.trim()!=='application/json')throw new Failure(400,'INVALID_REQUEST');
  const token=readOwnedCmsSessionToken(request);if(!token)throw new Failure(401,'AUTH_REQUIRED');
  const proof=await ownedCmsSessionRuntime.resolve(token),db=cmsPostgresRuntime();
  client=await db.pool.connect();await client.query('BEGIN');
  const result=await client.query(`SELECT id,resource,author_id,version FROM weact_cms.cms_owned_drafts WHERE id=$1 AND source='next' AND deleted_at IS NULL FOR UPDATE`,[id]);
  const draft=result.rows[0];if(!draft||draft.author_id!==proof.actorId)throw new Failure(403,'FORBIDDEN');
  async function authorize(){const current=await ownedCmsSessionRuntime.resolve(token!);const grant=await db.access.resolve(proof.actorId,draft!.resource);if(current.identityVersion!==proof.identityVersion||current.actorId!==proof.actorId||current.sessionId!==proof.sessionId||grant?.actorId!==proof.actorId||grant.resource!==draft!.resource||!grant.view||request.method==='POST'&&!grant.edit)throw new Failure(403,'FORBIDDEN');}
  await authorize();
  const publication=(await client.query('SELECT status FROM weact_cms.cms_owned_publications WHERE content_id=$1',[id])).rows[0];
  let output:unknown;
  if(request.method==='GET'){
   const rights=(await client.query(`SELECT r.asset_id FROM weact_cms.cms_owned_media_rights r JOIN weact_cms.cms_owned_media_assets a USING(asset_id) WHERE a.draft_id=$1 AND a.owner_actor_id=$2`,[id,proof.actorId])).rows.map(r=>r.asset_id);
   const metadata=(await client.query(`SELECT summary,to_char(publish_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "publishAt" FROM weact_cms.cms_owned_draft_metadata WHERE draft_id=$1`,[id])).rows[0];
   output={rights,summary:metadata?.summary??'',publishAt:metadata?.publishAt??null,status:publication?.status??'draft'};
  }else{
   if(publication)throw new Failure(409,'CONFLICT');
   const reader=request.body?.getReader();if(!reader)throw new Failure(400,'INVALID_REQUEST');let size=0;const chunks:Uint8Array[]=[];let timeout:ReturnType<typeof setTimeout>|undefined;const deadline=new Promise<never>((_,reject)=>{timeout=setTimeout(()=>reject(new Failure(400,'INVALID_REQUEST')),5000);});try{for(;;){const item=await Promise.race([reader.read(),deadline]);if(item.done)break;size+=item.value.length;if(size>16384)throw new Failure(400,'INVALID_REQUEST');chunks.push(item.value);}}finally{clearTimeout(timeout);void reader.cancel().catch(()=>{});}const raw=new Uint8Array(size);let offset=0;for(const chunk of chunks){raw.set(chunk,offset);offset+=chunk.length;}
   let body:Record<string,unknown>;try{body=cmsSourceJson(raw) as Record<string,unknown>;}catch{throw new Failure(400,'INVALID_REQUEST');}
   if(!body||typeof body!=='object'||Array.isArray(body)||body.version!==Number(draft.version))throw new Failure(409,'CONFLICT');
   if(kind==='rights'){
    if(Object.keys(body).sort().join(',')!=='assetId,confirmed,evidence,version'||typeof body.assetId!=='string'||!UUID.test(body.assetId)||body.confirmed!==true||typeof body.evidence!=='string'||!body.evidence.trim()||body.evidence.length>2000)throw new Failure(400,'INVALID_REQUEST');
    const asset=(await client.query('SELECT asset_id FROM weact_cms.cms_owned_media_assets WHERE asset_id=$1 AND draft_id=$2 AND owner_actor_id=$3 AND processing_status=$4',[body.assetId,id,proof.actorId,'ready'])).rows[0];if(!asset)throw new Failure(403,'FORBIDDEN');
    await client.query(`INSERT INTO weact_cms.cms_owned_media_rights(asset_id,actor_id,evidence) VALUES($1,$2,$3) ON CONFLICT(asset_id) DO UPDATE SET actor_id=EXCLUDED.actor_id,evidence=EXCLUDED.evidence,confirmed_at=statement_timestamp()`,[body.assetId,proof.actorId,body.evidence.trim()]);output={assetId:body.assetId,confirmed:true};
   }else{
    if(Object.keys(body).sort().join(',')!=='publishAt,summary,version'||typeof body.summary!=='string'||[...body.summary].length>300||!body.summary.isWellFormed()||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body.summary)||body.publishAt!==null&&(typeof body.publishAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(body.publishAt)||!Number.isFinite(Date.parse(body.publishAt))||new Date(body.publishAt).toISOString().replace('.000Z','Z')!==body.publishAt))throw new Failure(400,'INVALID_REQUEST');
    await client.query('INSERT INTO weact_cms.cms_owned_draft_metadata(draft_id,summary,publish_at) VALUES($1,$2,$3) ON CONFLICT(draft_id) DO UPDATE SET summary=EXCLUDED.summary,publish_at=EXCLUDED.publish_at',[id,body.summary.replace(/\s+/gu,' ').trim(),body.publishAt]);output={saved:true};
   }
  }
  await authorize();await client.query('COMMIT');return Response.json(output,{headers});
 }catch(error){if(client)await client.query('ROLLBACK').catch(()=>{});const status=error instanceof Failure||error instanceof CmsSessionError?error.status:503,code=error instanceof Failure||error instanceof CmsSessionError?error.code:'SOURCE_UNAVAILABLE';return Response.json({error:{code}},{status,headers});}
 finally{client?.release();}
}
