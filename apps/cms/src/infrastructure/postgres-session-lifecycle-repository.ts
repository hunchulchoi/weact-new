import 'server-only';
import type {OwnedIdentityRecord,OwnedSessionRecord} from '../contracts/owned-cms-session';
import type {SessionLifecycleRepository,SessionLifecycleTransaction} from '../contracts/owned-cms-session-lifecycle';
import {CmsSessionError} from '../application/cms-session-resolver';

export type SessionLifecycleSqlResult={rows:Record<string,unknown>[];rowCount:number|null};
/** One checked-out connection. The repository owns its transaction and release. */
export interface SessionLifecycleSqlClient{
 query(sql:string,values?:readonly unknown[]):Promise<SessionLifecycleSqlResult>;
 release():void;
}
export interface SessionLifecycleSqlPool{connect():Promise<SessionLifecycleSqlClient>}

const IDENTITY_SQL='SELECT actor_id,identity_version,disabled FROM weact_cms.cms_owned_identities WHERE actor_id = $1 COLLATE "C" FOR UPDATE';
const SESSION_SQL='SELECT source,token_digest,session_id,actor_id,identity_version,issued_at,expires_at,revoked_at FROM weact_cms.cms_owned_sessions WHERE token_digest = $1 COLLATE "C" LIMIT 2';
const SESSION_COLUMNS='source,token_digest,session_id,actor_id,identity_version,issued_at,expires_at,revoked_at';
function unavailable():never{throw new CmsSessionError('SOURCE_UNAVAILABLE');}
function fail(error?:unknown):never{if(error instanceof CmsSessionError)throw error;return unavailable();}
function actor(value:unknown):string{
 if(typeof value!=='string'||!value||!value.isWellFormed()||[...value].length>128||new TextEncoder().encode(value).byteLength>512||/[\u0000-\u001f\u007f]/.test(value))return unavailable();return value;
}
function digest(value:unknown):string{if(typeof value!=='string'||value.length!==71||!/^sha256:[a-f0-9]{64}$/.test(value))return unavailable();return value;}
function safeEpoch(value:unknown):number{
 const parsed=typeof value==='number'?value:typeof value==='string'&&value.length<=16&&/^(0|[1-9][0-9]*)$/.test(value)&&String(Number(value))===value?Number(value):NaN;
 if(!Number.isSafeInteger(parsed)||parsed<0)return unavailable();return parsed;
}
function exactRow(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))return unavailable();return value as Record<string,unknown>;
}
function checkedResult(value:unknown):SessionLifecycleSqlResult{
 if(!value||typeof value!=='object'||!Object.hasOwn(value,'rows')||!Object.hasOwn(value,'rowCount'))return unavailable();
 const result=value as SessionLifecycleSqlResult;if(!Array.isArray(result.rows)||(result.rowCount!==null&&(!Number.isSafeInteger(result.rowCount)||result.rowCount<0)))return unavailable();return result;
}
function checkedSelect(result:SessionLifecycleSqlResult):Record<string,unknown>[]{
 if(result.rowCount!==result.rows.length||result.rows.length>1)return unavailable();return result.rows;
}
function mapIdentity(value:unknown,expectedActor:string):OwnedIdentityRecord{
 const row=exactRow(value,['actor_id','identity_version','disabled']);if(actor(row.actor_id)!==expectedActor||typeof row.disabled!=='boolean')return unavailable();
 return {actorId:expectedActor,identityVersion:digest(row.identity_version),disabled:row.disabled};
}
function mapSession(value:unknown,expectedDigest:string):OwnedSessionRecord{
 const row=exactRow(value,['source','token_digest','session_id','actor_id','identity_version','issued_at','expires_at','revoked_at']);
 const sessionId=row.session_id;if(row.source!=='next'||digest(row.token_digest)!==expectedDigest||typeof sessionId!=='string'||sessionId.length!==36||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(sessionId))return unavailable();
 const issuedAt=safeEpoch(row.issued_at),expiresAt=safeEpoch(row.expires_at);if(expiresAt<=issuedAt)return unavailable();
 return {source:'next',tokenDigest:expectedDigest,sessionId,actorId:actor(row.actor_id),identityVersion:digest(row.identity_version),issuedAt,expiresAt,revokedAt:row.revoked_at===null?null:safeEpoch(row.revoked_at)};
}
function matching(result:SessionLifecycleSqlResult,expected:number):boolean{
 if(result.rowCount===null||result.rowCount!==result.rows.length)return unavailable();if(result.rowCount===0)return false;if(result.rowCount!==expected)return unavailable();return true;
}
const same=(left:unknown,right:unknown)=>JSON.stringify(left)===JSON.stringify(right);

/** New owned-session transaction adapter; no verifier, HTTP, cookie or WP path. */
export class PostgresSessionLifecycleRepository implements SessionLifecycleRepository{
 constructor(private readonly pool:SessionLifecycleSqlPool){}
 async transaction<T>(callback:(transaction:SessionLifecycleTransaction)=>Promise<T>):Promise<T>{
  let client:SessionLifecycleSqlClient;
  try{client=await this.pool.connect();}catch{unavailable();}
  let began=false,callbackFailed=false;
  try{
   const rawQuery=async(sql:string,values:readonly unknown[]=[]):Promise<SessionLifecycleSqlResult>=>{
    try{return checkedResult(await client.query(sql,values));}catch(error){return fail(error);}
   };
   await rawQuery('BEGIN ISOLATION LEVEL READ COMMITTED');began=true;let active=true;
   const query=async(sql:string,values:readonly unknown[]=[]):Promise<SessionLifecycleSqlResult>=>{if(!active)return unavailable();return rawQuery(sql,values);};
   const lockDigest=async(key:string):Promise<void>=>{await query('SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))',['weact.cms.session',key]);};
   const tx:SessionLifecycleTransaction={
    async readIdentity(actorValue){const key=actor(actorValue),result=await query(IDENTITY_SQL,[key]),rows=checkedSelect(result);return rows.length?mapIdentity(rows[0],key):null;},
    async readSession(digestValue){const key=digest(digestValue);await lockDigest(key);const result=await query(SESSION_SQL,[key]),rows=checkedSelect(result);return rows.length?mapSession(rows[0],key):null;},
    async insertSession(record){
     const canonical=mapSession({source:record.source,token_digest:record.tokenDigest,session_id:record.sessionId,actor_id:record.actorId,identity_version:record.identityVersion,issued_at:record.issuedAt,expires_at:record.expiresAt,revoked_at:record.revokedAt},record.tokenDigest);
     if(!same(canonical,record))return unavailable();
     const result=await query(`INSERT INTO weact_cms.cms_owned_sessions (${SESSION_COLUMNS}) VALUES ($1,$2,$3::uuid,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING token_digest`,[record.source,record.tokenDigest,record.sessionId,record.actorId,record.identityVersion,record.issuedAt,record.expiresAt,record.revokedAt]);
     if(result.rowCount===null||result.rowCount!==result.rows.length)return unavailable();if(result.rowCount===0)return false;if(result.rowCount!==1)return unavailable();
     const row=exactRow(result.rows[0],['token_digest']);if(digest(row.token_digest)!==record.tokenDigest)return unavailable();return true;
    },
    async compareAndRevoke(expected,revokedAt){
     const canonical=mapSession({source:expected.source,token_digest:expected.tokenDigest,session_id:expected.sessionId,actor_id:expected.actorId,identity_version:expected.identityVersion,issued_at:expected.issuedAt,expires_at:expected.expiresAt,revoked_at:expected.revokedAt},expected.tokenDigest);
     if(!same(canonical,expected)||expected.revokedAt!==null)return unavailable();const at=safeEpoch(revokedAt);
     const result=await query(`UPDATE weact_cms.cms_owned_sessions SET revoked_at = $1
      WHERE source = $2 AND token_digest = $3 COLLATE "C" AND session_id = $4::uuid AND actor_id = $5 COLLATE "C"
       AND identity_version = $6 COLLATE "C" AND issued_at = $7 AND expires_at = $8 AND revoked_at IS NULL RETURNING token_digest`,
      [at,expected.source,expected.tokenDigest,expected.sessionId,expected.actorId,expected.identityVersion,expected.issuedAt,expected.expiresAt]);
     if(!matching(result,1))return false;const row=exactRow(result.rows[0],['token_digest']);if(digest(row.token_digest)!==expected.tokenDigest)return unavailable();return true;
    },
   };
   let output:T;
   try{output=await callback(tx);}catch(error){callbackFailed=true;active=false;if(began){try{await rawQuery('ROLLBACK');}catch{/* Preserve callback failure. */}}throw error;}
   active=false;await rawQuery('COMMIT');return output;
  }catch(error){if(callbackFailed||error instanceof CmsSessionError)throw error;return fail();}
  finally{
   try{client.release();}catch{/* Do not replace the transaction outcome with pool cleanup errors. */}
  }
 }
}
