import 'server-only';
import type {OwnedSessionRepository,OwnedIdentityRepository,OwnedSessionRecord,OwnedIdentityRecord} from '../contracts/owned-cms-session';
import {CmsSessionError} from '../application/cms-session-resolver';

/** Inject a trusted, current PostgreSQL query client. The caller owns its
 * connection, query timeout, transaction and release; no SQL/endpoint input. */
export interface SessionSqlClient{
 query(sql:string,values:readonly unknown[]):Promise<{rows:Record<string,unknown>[];rowCount:number|null}>;
}
const SESSION_SQL='SELECT source,token_digest,session_id,actor_id,identity_version,issued_at,expires_at,revoked_at FROM weact_cms.cms_owned_sessions WHERE token_digest = $1 COLLATE "C" LIMIT 2';
const IDENTITY_SQL='SELECT actor_id,identity_version,disabled FROM weact_cms.cms_owned_identities WHERE actor_id = $1 COLLATE "C" LIMIT 2';
function unavailable():never{throw new CmsSessionError('SOURCE_UNAVAILABLE');}
function digest(value:unknown):string{
 if(typeof value!=='string'||value.length!==71||!/^sha256:[a-f0-9]{64}$/.test(value))unavailable();return value;
}
function actor(value:unknown):string{
 if(typeof value!=='string'||!value||!value.isWellFormed()||[...value].length>128||new TextEncoder().encode(value).byteLength>512||/[\u0000-\u001f\u007f]/.test(value))unavailable();return value;
}
function epoch(value:unknown):number{
 const parsed=typeof value==='number'?value:typeof value==='string'&&value.length<=16&&/^(0|[1-9][0-9]*)$/.test(value)&&String(Number(value))===value?Number(value):NaN;
 if(!Number.isSafeInteger(parsed)||parsed<0)unavailable();return parsed;
}
function row(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))unavailable();return value as Record<string,unknown>;
}
async function single(client:SessionSqlClient,sql:string,key:string):Promise<unknown|null>{
 const result=await client.query(sql,[key]);
 if(!result||typeof result!=='object'||!Object.hasOwn(result,'rows')||!Object.hasOwn(result,'rowCount')||!Array.isArray(result.rows)||!Number.isInteger(result.rowCount)||result.rowCount!==result.rows.length||result.rows.length>1)unavailable();
 if(result.rows.length===0)return null;
 if(!result.rows[0]||typeof result.rows[0]!=='object')unavailable();return result.rows[0];
}
function session(value:unknown,expectedDigest:string):OwnedSessionRecord{
 const record=row(value,['source','token_digest','session_id','actor_id','identity_version','issued_at','expires_at','revoked_at']);
 if(record.source!=='next'||digest(record.token_digest)!==expectedDigest||typeof record.session_id!=='string'||record.session_id.length!==36||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(record.session_id))unavailable();
 const issuedAt=epoch(record.issued_at),expiresAt=epoch(record.expires_at);if(expiresAt<=issuedAt)unavailable();
 return {source:'next',tokenDigest:expectedDigest,sessionId:record.session_id,actorId:actor(record.actor_id),identityVersion:digest(record.identity_version),issuedAt,expiresAt,revokedAt:record.revoked_at===null?null:epoch(record.revoked_at)};
}
function identity(value:unknown,expectedActor:string):OwnedIdentityRecord{
 const record=row(value,['actor_id','identity_version','disabled']);if(actor(record.actor_id)!==expectedActor||typeof record.disabled!=='boolean')unavailable();
 return {actorId:expectedActor,identityVersion:digest(record.identity_version),disabled:record.disabled};
}
/** Fresh fixed digest SELECT. Revocation/expiry decisions remain in the resolver. */
export class PostgresOwnedSessionRepository implements OwnedSessionRepository{
 constructor(private readonly client:SessionSqlClient){}
 async read(tokenDigest:string):Promise<OwnedSessionRecord|null>{
  try{const key=digest(tokenDigest),value=await single(this.client,SESSION_SQL,key);return value===null?null:session(value,key);}catch{unavailable();}
 }
}
/** Opaque current identity only; never a role, menu grant or WP account mapping. */
export class PostgresOwnedIdentityRepository implements OwnedIdentityRepository{
 constructor(private readonly client:SessionSqlClient){}
 async read(actorId:string):Promise<OwnedIdentityRecord|null>{
  try{const key=actor(actorId),value=await single(this.client,IDENTITY_SQL,key);return value===null?null:identity(value,key);}catch{unavailable();}
 }
}
