import 'server-only';

const RESOURCES = ['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report','popups','animals','schedules','board_layouts'] as const;
const LEGACY_CONTENT_RESOURCES = new Set<string>(['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report']);
export type OwnedCmsAccessResource = typeof RESOURCES[number];
export type OwnedCmsAccessGrant = Readonly<{
 actorId:string;resource:OwnedCmsAccessResource;view:boolean;fullRead:boolean;create:boolean;edit:boolean;delete:boolean;publish:boolean;
}>;
export interface OwnedCmsAccessReader{resolve(actorId:string,resource:string):Promise<OwnedCmsAccessGrant|null>}
export interface CmsAccessSqlClient {
 query(sql:string,values:readonly unknown[]):Promise<{rows:Record<string,unknown>[];rowCount:number|null}>;
}
export class CmsAccessRepositoryError extends Error {
 constructor(){super('CMS access policy is unavailable');this.name='CmsAccessRepositoryError';}
}

const SQL=`SELECT a.actor_id,i.identity_version,i.disabled,a.capabilities,a.cms_policy
 FROM weact_cms.cms_owned_accounts a
 JOIN weact_cms.cms_owned_identities i ON i.actor_id=a.actor_id
 WHERE a.actor_id=$1 COLLATE "C" AND i.disabled=false LIMIT 2`;
const empty=(actorId:string,resource:OwnedCmsAccessResource):OwnedCmsAccessGrant=>({actorId,resource,view:false,fullRead:false,create:false,edit:false,delete:false,publish:false});
function unavailable():never{throw new CmsAccessRepositoryError();}
function actor(value:string):string{
 if(typeof value!=='string'||!value||!value.isWellFormed()||[...value].length>128||Buffer.byteLength(value)>512||/[\u0000-\u001f\u007f]/.test(value))return unavailable();
 return value;
}
function object(value:unknown):Record<string,unknown>|null{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)return null;
 const descriptors=Object.getOwnPropertyDescriptors(value);
 if(Reflect.ownKeys(value).some(key=>typeof key!=='string'||!descriptors[key]!.enumerable||!Object.hasOwn(descriptors[key]!,'value')))return null;
 return value as Record<string,unknown>;
}
function validPolicy(value:unknown):Record<string,unknown>|null{
 const policy=object(value);if(!policy||policy.version!==1||Object.keys(policy).some(key=>!['version','resources','accounts','donations'].includes(key))||(Object.hasOwn(policy,'donations')&&typeof policy.donations!=='boolean'))return null;
 const resources=object(policy.resources);if(!resources||Object.keys(resources).length>100)return null;
 for(const [resource,grantValue] of Object.entries(resources)){
  // Keep the source policy's unrelated entries intact during migration.
  // Only resolve()'s fixed native resource argument can ever turn one into a grant.
  if(!/^[a-z][a-z0-9_.-]{0,127}$/.test(resource))return null;
  const grant=object(grantValue);if(!grant||Object.keys(grant).some(key=>!['view','fullRead','create','edit','delete','publish'].includes(key)))return null;
  if(Object.values(grant).some(value=>typeof value!=='boolean'))return null;
 }
 return resources;
}
function map(value:unknown,actorId:string,resource:OwnedCmsAccessResource):OwnedCmsAccessGrant{
 const row=object(value);if(!row||Reflect.ownKeys(row).length!==5||!['actor_id','identity_version','disabled','capabilities','cms_policy'].every(key=>Object.hasOwn(row,key)))return unavailable();
 if(row.actor_id!==actorId||typeof row.disabled!=='boolean'||typeof row.identity_version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.identity_version))return unavailable();
 if(row.disabled)return unavailable();
 const capabilities=object(row.capabilities);if(!capabilities||Object.values(capabilities).some(flag=>typeof flag!=='boolean'))return unavailable();
 if(capabilities.read!==true)return empty(actorId,resource);
 if(row.cms_policy===null){
  if(!LEGACY_CONTENT_RESOURCES.has(resource)||capabilities.edit_weact_contents!==true)return empty(actorId,resource);
  const story=resource.startsWith('stories.')&&resource!=='stories.intro';
  return {actorId,resource,view:true,fullRead:capabilities.read_private_weact_contents===true,create:story,edit:true,delete:capabilities.delete_weact_contents===true,publish:story&&capabilities.publish_weact_contents===true};
 }
 const resources=validPolicy(row.cms_policy);if(!resources)return empty(actorId,resource);
 const policy=object(resources[resource]);
 // A migrated `read` capability is the account-level prerequisite. Per-resource
 // grants come only from the reviewed v1 policy; roles never imply permissions.
 if(!policy||policy.view!==true)return empty(actorId,resource);
 return {actorId,resource,view:true,fullRead:policy.fullRead===true,create:policy.create===true,edit:policy.edit===true,delete:policy.delete===true,publish:policy.publish===true};
}

/** Reads only explicit migrated capabilities and a versioned per-resource policy. */
export class PostgresOwnedCmsAccessRepository {
 constructor(private readonly client:CmsAccessSqlClient){}
 async resolve(actorIdValue:string,resourceValue:string):Promise<OwnedCmsAccessGrant|null>{
  const actorId=actor(actorIdValue);
  if(typeof resourceValue!=='string'||!RESOURCES.includes(resourceValue as OwnedCmsAccessResource))return unavailable();
  const resource=resourceValue as OwnedCmsAccessResource;
  try{
   const result=await this.client.query(SQL,[actorId]);
   if(!result||typeof result!=='object'||!Array.isArray(result.rows)||!Number.isInteger(result.rowCount)||result.rowCount!==result.rows.length||result.rows.length>2)return unavailable();
   if(result.rows.length===0)return null;
   if(result.rows.length!==1)return unavailable();
   return map(result.rows[0],actorId,resource);
  }catch{unavailable();}
 }
}
