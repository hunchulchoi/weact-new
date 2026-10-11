import type {OwnedSessionRepository,OwnedIdentityRepository,OwnedSessionRecord,OwnedIdentityRecord,OwnedSessionProof} from '../contracts/owned-cms-session';
export class CmsSessionError extends Error{
 constructor(public readonly code:'AUTH_REQUIRED'|'SOURCE_UNAVAILABLE'){super('CMS session could not be verified');this.name='CmsSessionError';}
 get status(){return this.code==='AUTH_REQUIRED'?401:503;}
}
function fail(code:'AUTH_REQUIRED'|'SOURCE_UNAVAILABLE'):never{throw new CmsSessionError(code);}
function shape(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))fail('SOURCE_UNAVAILABLE');return value as Record<string,unknown>;
}
function actor(value:unknown):string{
 if(typeof value!=='string'||!value||!value.isWellFormed()||[...value].length>128||new TextEncoder().encode(value).byteLength>512||/[\u0000-\u001f\u007f]/.test(value))fail('SOURCE_UNAVAILABLE');return value;
}
function digest(value:unknown):string{if(typeof value!=='string'||!/^sha256:[a-f0-9]{64}$/.test(value))fail('SOURCE_UNAVAILABLE');return value;}
function epoch(value:unknown):number{if(!Number.isSafeInteger(value)||(value as number)<0)fail('SOURCE_UNAVAILABLE');return value as number;}
function session(value:unknown,expectedDigest:string):OwnedSessionRecord{
 const row=shape(value,['source','tokenDigest','sessionId','actorId','identityVersion','issuedAt','expiresAt','revokedAt']);
 if(row.source!=='next'||digest(row.tokenDigest)!==expectedDigest||typeof row.sessionId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(row.sessionId))fail('SOURCE_UNAVAILABLE');
 const issuedAt=epoch(row.issuedAt),expiresAt=epoch(row.expiresAt),revokedAt=row.revokedAt===null?null:epoch(row.revokedAt);if(expiresAt<=issuedAt)fail('SOURCE_UNAVAILABLE');
 return {source:'next',tokenDigest:expectedDigest,sessionId:row.sessionId,actorId:actor(row.actorId),identityVersion:digest(row.identityVersion),issuedAt,expiresAt,revokedAt};
}
function identity(value:unknown,actorId:string):OwnedIdentityRecord{
 const row=shape(value,['actorId','identityVersion','disabled']);if(actor(row.actorId)!==actorId||typeof row.disabled!=='boolean')fail('SOURCE_UNAVAILABLE');return {actorId,identityVersion:digest(row.identityVersion),disabled:row.disabled};
}
const same=(before:unknown,after:unknown)=>JSON.stringify(before)===JSON.stringify(after);
/** Pure application composition for NEW independently-issued opaque sessions.
 * No credential verification/issuance/cookie/DB/HTTP/framework/WP implementation. */
export class OwnedCmsSessionResolver{
 constructor(private readonly ports:{sessions:OwnedSessionRepository;identities:OwnedIdentityRepository;now?:()=>number}){}
 private current(row:OwnedSessionRecord):void{
  const now=epoch(this.ports.now?.()??Date.now());if(row.revokedAt!==null||now<row.issuedAt||now>=row.expiresAt)fail('AUTH_REQUIRED');
 }
 async resolve(credential:unknown):Promise<OwnedSessionProof>{
  try{
   if(typeof credential!=='string'||!/^[a-f0-9]{64}$/.test(credential))fail('AUTH_REQUIRED');
   // Hash the canonical hexadecimal token representation, not decoded bytes.
   const hashed=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(credential));
   const tokenDigest='sha256:'+Array.from(new Uint8Array(hashed),byte=>byte.toString(16).padStart(2,'0')).join('');
   const read=async()=>{const value=await this.ports.sessions.read(tokenDigest);if(value===null)fail('AUTH_REQUIRED');const row=session(value,tokenDigest);this.current(row);return row;};
   const principal=async(row:OwnedSessionRecord)=>{const value=await this.ports.identities.read(row.actorId);if(value===null)fail('AUTH_REQUIRED');const user=identity(value,row.actorId);if(user.disabled||user.identityVersion!==row.identityVersion)fail('AUTH_REQUIRED');return user;};
   const first=await read(),initial=await principal(first),current=await read();if(!same(first,current))fail('AUTH_REQUIRED');
   const final=await principal(current);if(!same(initial,final))fail('AUTH_REQUIRED');this.current(current);
   return {actorId:current.actorId,sessionId:current.sessionId,expiresAt:current.expiresAt,identityVersion:current.identityVersion};
  }catch(error){if(error instanceof CmsSessionError)throw error;fail('SOURCE_UNAVAILABLE');}
 }
}
