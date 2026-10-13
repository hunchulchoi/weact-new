import {sanitizeOwnedDraftHtml} from '../lib/owned-draft-sanitize';
import {OWNED_DRAFT_RESOURCES,type DraftAuthority,type DraftAuthorityPort,type DraftRepositoryPort,type DraftRevision,type DraftMutationReceipt,type OwnedCmsDraft,type OwnedDraftCommand,type OwnedDraftOperation,type OwnedDraftReadInput,type OwnedDraftResource,type OwnedDraftResult} from '../contracts/owned-cms-draft';
export class CmsDraftServiceError extends Error{
 constructor(public readonly code:'INVALID_REQUEST'|'AUTH_REQUIRED'|'FORBIDDEN'|'CONFLICT'|'SOURCE_UNAVAILABLE'){
  super('CMS draft operation failed');this.name='CmsDraftServiceError';
 }
 get status(){return {INVALID_REQUEST:400,AUTH_REQUIRED:401,FORBIDDEN:403,CONFLICT:409,SOURCE_UNAVAILABLE:503}[this.code];}
}
function fail(code:ConstructorParameters<typeof CmsDraftServiceError>[0]):never{throw new CmsDraftServiceError(code);}
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
function record(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).length!==keys.length||keys.some(key=>!Object.hasOwn(value,key)))fail('SOURCE_UNAVAILABLE');return value as Record<string,unknown>;
}
function text(value:unknown,scalars:number,bytes:number,multiline=false):string{
 if(typeof value!=='string'||!value.isWellFormed()||[...value].length>scalars||new TextEncoder().encode(value).byteLength>bytes||(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value))fail('SOURCE_UNAVAILABLE');return value;
}
function date(value:unknown):string{
 if(typeof value!=='string'||!/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value).toISOString().replace('.000Z','Z')!==value)fail('SOURCE_UNAVAILABLE');return value;
}
const resource=(value:unknown):OwnedDraftResource=>{if(!OWNED_DRAFT_RESOURCES.includes(value as OwnedDraftResource))fail('SOURCE_UNAVAILABLE');return value as OwnedDraftResource;};
function actor(value:unknown):string{const id=text(value,128,512);if(!id)fail('SOURCE_UNAVAILABLE');return id;}
const integer=(value:unknown):number=>{if(!Number.isSafeInteger(value)||(value as number)<1)fail('SOURCE_UNAVAILABLE');return value as number;};
function command(value:unknown,operation:'create'|'update'):OwnedDraftCommand{
 try{
  const keys=['mutationId','resource','title','body',...(operation==='update'?['id','version']:[])],row=record(value,keys);
  if(!uuid(row.mutationId)||(operation==='update'&&!uuid(row.id)))fail('INVALID_REQUEST');
  const title=text(row.title,300,1200);if(!title.replace(/^ +| +$/g,''))fail('INVALID_REQUEST');
  const body=text(row.body,2097152,2097152,true);
  return {operation,mutationId:row.mutationId,resource:resource(row.resource),title,body:sanitizeOwnedDraftHtml(body),...(operation==='update'?{id:row.id,version:integer(row.version)}:{})} as OwnedDraftCommand;
 }catch{fail('INVALID_REQUEST');}
}
function readInput(value:unknown):OwnedDraftReadInput{
 try{
  const row=record(value,['resource','id']);if(!uuid(row.id))fail('INVALID_REQUEST');
  return {resource:resource(row.resource),id:row.id};
 }catch{fail('INVALID_REQUEST');}
}
function draft(value:unknown):OwnedCmsDraft{
 const row=record(value,['id','source','status','resource','version','authorId','title','body','createdAt','updatedAt']);
 if(!uuid(row.id)||row.source!=='next'||row.status!=='draft')fail('SOURCE_UNAVAILABLE');
 const title=text(row.title,300,1200);if(!title.replace(/^ +| +$/g,''))fail('SOURCE_UNAVAILABLE');
 const createdAt=date(row.createdAt),updatedAt=date(row.updatedAt);if(updatedAt<createdAt)fail('SOURCE_UNAVAILABLE');
 return {id:row.id,source:'next',status:'draft',resource:resource(row.resource),version:integer(row.version),authorId:actor(row.authorId),title,body:text(row.body,2097152,2097152,true),createdAt,updatedAt};
}
function frame(value:unknown):DraftAuthority{
 const row=record(value,['actorId','version']);if(typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version))fail('SOURCE_UNAVAILABLE');return {actorId:actor(row.actorId),version:row.version};
}
function revision(value:unknown):DraftRevision{
 const row=record(value,['mutationId','draftId','version','actorId','before','after']);if(!uuid(row.mutationId)||!uuid(row.draftId))fail('SOURCE_UNAVAILABLE');
 const after=draft(row.after),before=row.before===null?null:draft(row.before),version=integer(row.version);
 if(after.id!==row.draftId||after.version!==version||(before?before.id!==after.id||before.version!==version-1||before.resource!==after.resource||before.authorId!==after.authorId||before.createdAt!==after.createdAt||before.updatedAt>after.updatedAt:version!==1))fail('SOURCE_UNAVAILABLE');
 return {mutationId:row.mutationId,draftId:row.draftId,version,actorId:actor(row.actorId),before,after};
}
function receipt(value:unknown):DraftMutationReceipt{
 const row=record(value,['mutationId','actorId','operation','resource','draftId','beforeVersion','afterVersion','requestHash','draftDigest']);
 if(!uuid(row.mutationId)||!uuid(row.draftId)||!['create','update'].includes(row.operation as string))fail('SOURCE_UNAVAILABLE');
 const beforeVersion=row.beforeVersion===null?null:integer(row.beforeVersion),afterVersion=integer(row.afterVersion);
 if(row.operation==='create'?beforeVersion!==null||afterVersion!==1:beforeVersion===null||beforeVersion>=Number.MAX_SAFE_INTEGER||afterVersion!==beforeVersion+1)fail('SOURCE_UNAVAILABLE');
 for(const key of ['requestHash','draftDigest'])if(typeof row[key]!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row[key] as string))fail('SOURCE_UNAVAILABLE');
 return {mutationId:row.mutationId,actorId:actor(row.actorId),operation:row.operation as 'create'|'update',resource:resource(row.resource),draftId:row.draftId,beforeVersion,afterVersion,requestHash:row.requestHash as string,draftDigest:row.draftDigest as string};
}
async function fingerprint(value:unknown):Promise<string>{
 const bytes=new TextEncoder().encode(JSON.stringify(value)),hash=await crypto.subtle.digest('SHA-256',bytes);
 return 'sha256:'+Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('');
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
/** No WP, HTTP, DB driver, filesystem or framework dependency. Never a live grant. */
export class OwnedCmsDraftService{
 constructor(private readonly ports:{authority:DraftAuthorityPort;repository:DraftRepositoryPort;now?:()=>string;newId?:()=>string}){}
 async create(input:unknown):Promise<OwnedDraftResult>{return this.execute(command(input,'create'));}
 async update(input:unknown):Promise<OwnedDraftResult>{return this.execute(command(input,'update'));}
 async read(input:unknown):Promise<OwnedCmsDraft|null>{return this.readOwned(readInput(input));}
 private async authorize(operation:OwnedDraftOperation,resource:OwnedDraftResource,id:string|null,expected?:DraftAuthority):Promise<DraftAuthority>{
  const value=await this.ports.authority.authorize(operation,resource,id);if(value===null)fail('FORBIDDEN');const current=frame(value);if(expected&&!same(expected,current))fail('FORBIDDEN');return current;
 }
 private async readOwned(input:OwnedDraftReadInput):Promise<OwnedCmsDraft|null>{
  try{
   const initial=await this.authorize('read',input.resource,input.id);
   const value=await this.ports.repository.transaction(async tx=>{
    await this.authorize('read',input.resource,input.id,initial);
    const raw=await tx.read(input.id);
    if(raw===null){await this.authorize('read',input.resource,input.id,initial);return null;}
    const row=draft(raw),matches=row.id===input.id&&row.resource===input.resource&&row.authorId===initial.actorId;
    await this.authorize('read',input.resource,input.id,initial);
    return matches?structuredClone(row):null;
   });
   await this.authorize('read',input.resource,input.id,initial);
   if(value===null)return null;
   const result=draft(value);if(result.id!==input.id||result.resource!==input.resource)fail('SOURCE_UNAVAILABLE');
   return structuredClone(result);
  }catch(error){if(error instanceof CmsDraftServiceError)throw error;fail('SOURCE_UNAVAILABLE');}
 }
 private async execute(input:OwnedDraftCommand):Promise<OwnedDraftResult>{
  try{
   const initial=await this.authorize(input.operation,input.resource,input.operation==='update'?input.id:null);let expectedResult:OwnedDraftResult|undefined;
   const value=await this.ports.repository.transaction(async tx=>{
    await this.authorize(input.operation,input.resource,input.operation==='update'?input.id:null,initial);
    const stored=await tx.readMutation(initial.actorId,input.mutationId);
    const old=stored===null?null:receipt(stored);
    if(old&&(old.actorId!==initial.actorId||old.operation!==input.operation||old.resource!==input.resource||old.beforeVersion!==(input.operation==='update'?input.version:null)))fail('CONFLICT');
    const id=input.operation==='update'?input.id:old?.draftId??(this.ports.newId?.()??crypto.randomUUID());
    if(!uuid(id))fail('SOURCE_UNAVAILABLE');
    const requestHash=await fingerprint({actorId:initial.actorId,draftId:id,...input});
    if(old&&old.requestHash!==requestHash)fail('CONFLICT');
    const raw=await tx.read(id),before=raw===null?null:draft(raw);if(before&&(before.id!==id||before.resource!==input.resource))fail('CONFLICT');
    if(before&&before.authorId!==initial.actorId)fail('FORBIDDEN');
    if(old!==null){
     if(before===null||before.version!==old.afterVersion||await fingerprint(before)!==old.draftDigest||(input.operation==='create'&&before.authorId!==initial.actorId))fail('CONFLICT');
     const proof=revision(await tx.readRevision(initial.actorId,input.mutationId));if(proof.mutationId!==input.mutationId||proof.actorId!==initial.actorId||!same(proof.after,before))fail('SOURCE_UNAVAILABLE');
     await this.authorize(input.operation,input.resource,input.operation==='update'?input.id:null,initial);expectedResult={draft:before,replayed:true};return structuredClone(expectedResult);
    }
    if(input.operation==='create'?before!==null:before===null||before.version!==input.version||before.version>=Number.MAX_SAFE_INTEGER)fail('CONFLICT');
    const at=date(this.ports.now?.()??new Date().toISOString().replace(/\.\d{3}Z$/,'Z'));if(before&&at<before.updatedAt)fail('SOURCE_UNAVAILABLE');
    const after:OwnedCmsDraft={id,source:'next',status:'draft',resource:input.resource,version:before?before.version+1:1,authorId:before?.authorId??initial.actorId,title:input.title,body:input.body,createdAt:before?.createdAt??at,updatedAt:at};
    const changed=input.operation==='create'?await tx.insert(structuredClone(after)):await tx.compareAndSet(input.version,structuredClone(after));if(changed!==true)fail('CONFLICT');
    const history:DraftRevision={mutationId:input.mutationId,draftId:id,version:after.version,actorId:initial.actorId,before,after};
    const saved:DraftMutationReceipt={mutationId:input.mutationId,actorId:initial.actorId,operation:input.operation,resource:input.resource,draftId:id,beforeVersion:input.operation==='update'?input.version:null,afterVersion:after.version,requestHash,draftDigest:await fingerprint(after)};
    await tx.appendRevision(structuredClone(history));await tx.recordMutation(structuredClone(saved));
    if(!same(draft(await tx.read(id)),after)||!same(revision(await tx.readRevision(initial.actorId,input.mutationId)),history)||!same(receipt(await tx.readMutation(initial.actorId,input.mutationId)),saved))fail('SOURCE_UNAVAILABLE');
    await this.authorize(input.operation,input.resource,input.operation==='update'?input.id:null,initial);expectedResult={draft:after,replayed:false};return structuredClone(expectedResult);
   });
   // A denial after COMMIT suppresses private output. There is no compensation/retry.
   await this.authorize(input.operation,input.resource,input.operation==='update'?input.id:null,initial);
   const row=record(value,['draft','replayed']),result={draft:draft(row.draft),replayed:row.replayed};
   if(typeof result.replayed!=='boolean'||!same(result,expectedResult))fail('SOURCE_UNAVAILABLE');
   return structuredClone(result) as OwnedDraftResult;
  }catch(error){if(error instanceof CmsDraftServiceError)throw error;fail('SOURCE_UNAVAILABLE');}
 }
}
