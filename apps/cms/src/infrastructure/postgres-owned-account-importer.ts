import 'server-only';
import {createHash} from 'node:crypto';
import type {OwnedCredentialAccount} from '../contracts/owned-cms-credentials';
import {CmsSessionError} from '../application/cms-session-resolver';
import {ownedCredentialAccountValue} from './owned-cms-account-value';

type AccountBatch={version:1;records:OwnedCredentialAccount[]};
type AccountSqlResult={rows:Record<string,unknown>[];rowCount:number|null};
export interface AccountImportClient{query(sql:string,values?:readonly unknown[]):Promise<AccountSqlResult>;release(discard?:boolean):void}
export interface AccountImportPool{connect():Promise<AccountImportClient>}
function unavailable():never{throw new CmsSessionError('SOURCE_UNAVAILABLE');}
function object(value:unknown):value is Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)return false;const d=Object.getOwnPropertyDescriptors(value);return Reflect.ownKeys(value).every(key=>typeof key==='string'&&d[key]?.enumerable&&Object.hasOwn(d[key]!,'value'));}
function canonical(value:unknown):string{
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(object(value))return '{'+Object.keys(value).sort().map(key=>JSON.stringify(key)+':'+canonical(value[key])).join(',')+'}';
 return JSON.stringify(value);
}
function version(value:unknown):string{return 'sha256:'+createHash('sha256').update(canonical(value)).digest('hex');}
const FIELDS=['actorId','login','passwordHash','hashProfile','disabled','roles','capabilities','policy'] as const;
function account(value:unknown):OwnedCredentialAccount{
 if(!object(value)||Reflect.ownKeys(value).length!==FIELDS.length||Reflect.ownKeys(value).some(key=>typeof key!=='string'||!FIELDS.includes(key as typeof FIELDS[number])))return unavailable();
 const identityVersion=version(Object.fromEntries(FIELDS.map(key=>[key,value[key]])));
 return ownedCredentialAccountValue({...value,identityVersion},value.login as string);
}
export function parseOwnedAccountImportBatch(value:unknown):AccountBatch{
 if(!object(value)||Reflect.ownKeys(value).length!==2||value.version!==1||!Array.isArray(value.records)||value.records.length<1||value.records.length>10000)return unavailable();
 const records=value.records.map(account),actors=new Set<string>(),logins=new Set<string>();
 for(const item of records){if(actors.has(item.actorId)||logins.has(item.login))return unavailable();actors.add(item.actorId);logins.add(item.login);}
 return {version:1,records};
}
function rowCount(result:AccountSqlResult,maximum=1):void{
 if(!result||!Array.isArray(result.rows)||!Number.isInteger(result.rowCount)||result.rowCount!==result.rows.length||result.rows.length>maximum)unavailable();
}
function sameIdentity(row:Record<string,unknown>,item:OwnedCredentialAccount):boolean{return row.actor_id===item.actorId&&row.identity_version===item.identityVersion&&row.disabled===item.disabled;}
function sameAccount(row:Record<string,unknown>,item:OwnedCredentialAccount):boolean{
 let roles=row.roles,capabilities=row.capabilities,policy=row.cms_policy;
 try{if(typeof roles==='string')roles=JSON.parse(roles) as unknown;if(typeof capabilities==='string')capabilities=JSON.parse(capabilities) as unknown;if(typeof policy==='string')policy=JSON.parse(policy) as unknown;}catch{return false;}
 try{
  const existing=ownedCredentialAccountValue({actorId:row.actor_id,login:row.login,passwordHash:row.password_hash,hashProfile:row.hash_profile,identityVersion:row.identity_version,disabled:row.disabled,roles,capabilities,policy},item.login);
  return canonical(existing)===canonical(item);
 }catch{return false;}
}

/** Insert-only account provisioning. Roles, capabilities and per-resource policy must be present in the reviewed export. */
export class PostgresOwnedAccountImporter{
 constructor(private readonly pool:AccountImportPool){}
 async import(input:unknown):Promise<{inserted:number;replayed:number}>{
  const batch=parseOwnedAccountImportBatch(input);let client:AccountImportClient;try{client=await this.pool.connect();}catch{unavailable();}let inserted=0,replayed=0,commitAttempted=false,committed=false;
  try{
   await client.query('BEGIN');
   for(const item of batch.records){
    const identity=await client.query(`INSERT INTO weact_cms.cms_owned_identities(actor_id,identity_version,disabled) VALUES($1,$2,$3)
     ON CONFLICT DO NOTHING RETURNING actor_id,identity_version,disabled`,[item.actorId,item.identityVersion,item.disabled]);
    rowCount(identity);
    if(identity.rows.length===1){if(!sameIdentity(identity.rows[0]!,item))return unavailable();}
    else{
     const saved=await client.query('SELECT actor_id,identity_version,disabled FROM weact_cms.cms_owned_identities WHERE actor_id=$1 COLLATE "C"',[item.actorId]);rowCount(saved);
     if(saved.rows.length!==1||!sameIdentity(saved.rows[0]!,item))return unavailable();
    }
    const result=await client.query(`INSERT INTO weact_cms.cms_owned_accounts(actor_id,login,password_hash,hash_profile,roles,capabilities,cms_policy)
     VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb) ON CONFLICT DO NOTHING RETURNING actor_id`,[item.actorId,item.login,item.passwordHash,item.hashProfile,JSON.stringify(item.roles),JSON.stringify(item.capabilities),item.policy===null?null:JSON.stringify(item.policy)]);
    rowCount(result);
    if(result.rows.length===1){if(result.rows[0]!.actor_id!==item.actorId)return unavailable();inserted++;}
    else{
     const saved=await client.query(`SELECT actor_id,login,password_hash,hash_profile,identity_version,disabled,roles,capabilities,cms_policy
      FROM weact_cms.cms_owned_accounts a JOIN weact_cms.cms_owned_identities i USING(actor_id)
      WHERE a.actor_id=$1 COLLATE "C" OR a.login=$2 COLLATE "C"`,[item.actorId,item.login]);rowCount(saved,2);
     if(saved.rows.length!==1||!sameAccount(saved.rows[0]!,item))return unavailable();replayed++;
    }
   }
   commitAttempted=true;await client.query('COMMIT');committed=true;return {inserted,replayed};
  }catch{if(!commitAttempted){try{await client.query('ROLLBACK');}catch{}}return unavailable();}finally{try{client.release(!committed);}catch{/* Do not replace a completed commit with a cleanup failure. */}}
 }
}
