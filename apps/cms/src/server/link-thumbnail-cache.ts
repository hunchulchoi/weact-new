import 'server-only';
import {createHash} from 'node:crypto';
import {normalizeLinkCard} from '@/lib/link-card';
import {RESOURCE_IDS} from './source-contract';
import {fetchPublicThumbnail,type LinkThumbnailMime} from './link-thumbnail-fetch';
import {normalizeLinkThumbnail} from './link-thumbnail-image';
export type LinkThumbnailIdentity={actorId:number;resource:string;id:string;version:string;url:string};
export class LinkThumbnailError extends Error {
 constructor(public readonly status:400|422|429|503,public readonly code=status===429?'RATE_LIMITED':'LINK_THUMBNAIL_UNAVAILABLE'){
  super(status===429?'링크 사진 요청이 많습니다. 잠시 후 다시 시도해 주세요.':'링크 사진을 가져올 수 없습니다.');
 }
}
type Dependencies={now?:()=>number;fetch?:(url:string,signal?:AbortSignal,options?:{beforeRequest?:(hostname:string,hopIndex:number)=>void})=>Promise<{url:string;bytes:Uint8Array;mime:LinkThumbnailMime}>;normalize?:(bytes:Uint8Array,mime:string,signal?:AbortSignal)=>Promise<Uint8Array>};
type Counter={until:number;count:number};
const MAX_CACHE=16*1024*1024,MAX_RESULT=2*1024*1024;
export class LinkThumbnailCache {
 private readonly now:()=>number;private readonly fetcher:NonNullable<Dependencies['fetch']>;private readonly normalize:NonNullable<Dependencies['normalize']>;
 private readonly actors=new Map<number,Counter>();private readonly domains=new Map<string,Counter>();private global:Counter={until:0,count:0};
 private readonly cache=new Map<string,{until:number;bytes:Uint8Array}>();private cacheBytes=0;
 private readonly pending=new Map<string,Promise<Uint8Array>>();
 constructor(deps:Dependencies={}){this.now=deps.now??Date.now;this.fetcher=deps.fetch??fetchPublicThumbnail;this.normalize=deps.normalize??normalizeLinkThumbnail;}
 private pruneQuota(now:number){for(const[key,value]of this.actors)if(value.until<=now)this.actors.delete(key);for(const[key,value]of this.domains)if(value.until<=now)this.domains.delete(key);}
 private quota(actor:number,domain:string):void {
  const now=this.now();this.pruneQuota(now);if(this.global.until<=now)this.global={until:now+60000,count:0};
  const a=this.actors.get(actor),d=this.domains.get(domain);
  if((!a && this.actors.size>=256)||(!d && this.domains.size>=256)||(a?.count??0)>=20||(d?.count??0)>=20||this.global.count>=60)throw new LinkThumbnailError(429);
  this.actors.set(actor,{until:a?.until??now+60000,count:(a?.count??0)+1});this.domains.set(domain,{until:d?.until??now+60000,count:(d?.count??0)+1});this.global.count++;
 }
 private redirectQuota(domain:string):void {
  const now=this.now();this.pruneQuota(now);const d=this.domains.get(domain);
  if((!d && this.domains.size>=256)||(d?.count??0)>=20)throw new LinkThumbnailError(429);
  this.domains.set(domain,{until:d?.until??now+60000,count:(d?.count??0)+1});
 }
 private remove(key:string){const item=this.cache.get(key);if(item){this.cacheBytes-=item.bytes.byteLength;this.cache.delete(key);}}
 private async wait(operation:Promise<Uint8Array>,signal?:AbortSignal):Promise<Uint8Array>{
  if(!signal)return new Uint8Array(await operation);
  let rejectAbort!:(error:LinkThumbnailError)=>void;const aborted=new Promise<never>((_,reject)=>rejectAbort=reject);
  const abort=()=>rejectAbort(new LinkThumbnailError(503));signal.addEventListener('abort',abort,{once:true});
  try{if(signal.aborted)throw new LinkThumbnailError(503);return new Uint8Array(await Promise.race([operation,aborted]));}
  finally{signal.removeEventListener('abort',abort);}
 }
 async get(input:LinkThumbnailIdentity,signal?:AbortSignal):Promise<Uint8Array>{
  const plain=!!input && typeof input==='object' && Object.getPrototypeOf(input)===Object.prototype;
  const card=plain && typeof input.url==='string'?normalizeLinkCard(input.url,'링크'):null;
  if(!plain || Object.keys(input).length!==5 || !['actorId','resource','id','version','url'].every(key=>Object.hasOwn(input,key)) || !card || card.url!==input.url
   || !RESOURCE_IDS.includes(input.resource as typeof RESOURCE_IDS[number]) || !Number.isSafeInteger(input.actorId) || input.actorId<1
   || typeof input.id!=='string' || !/^wp:[1-9][0-9]{0,14}$/.test(input.id) || typeof input.version!=='string' || !/^sha256:[a-f0-9]{64}$/.test(input.version))throw new LinkThumbnailError(400,'INVALID_REQUEST');
  if(signal?.aborted)throw new LinkThumbnailError(503);this.quota(input.actorId,card.source);
  const key=createHash('sha256').update(JSON.stringify([input.actorId,input.resource,input.id,input.version,card.url])).digest('hex'),now=this.now();
  for(const[key,item]of this.cache)if(item.until<=now)this.remove(key);
  const cached=this.cache.get(key);if(cached)return new Uint8Array(cached.bytes);
  const pending=this.pending.get(key);if(pending)return this.wait(pending,signal);
  if(this.pending.size>=4)throw new LinkThumbnailError(429);
  // One canceled waiter never frees the native work slot or cancels another authorized waiter.
  const operation=(async()=>{
   try{
    const deadline=AbortSignal.timeout(10000);
    const source=await this.fetcher(card.url,deadline,{beforeRequest:(host,hop)=>{if(hop>0)this.redirectQuota(host);}});
    let bytes:Uint8Array;try{bytes=await this.normalize(source.bytes,source.mime,deadline);}catch{throw new LinkThumbnailError(422);}
    if(!(bytes instanceof Uint8Array) || !bytes.byteLength || bytes.byteLength>MAX_RESULT)throw new LinkThumbnailError(422);
    const result=new Uint8Array(bytes);
    while(this.cache.size>=64 || this.cacheBytes+result.byteLength>MAX_CACHE)this.remove(this.cache.keys().next().value!);
    this.cache.set(key,{until:this.now()+600000,bytes:result});this.cacheBytes+=result.byteLength;return result;
   }catch(error){if(error instanceof LinkThumbnailError)throw error;throw new LinkThumbnailError(503);}
  })();
  this.pending.set(key,operation);
  void operation.then(()=>this.pending.delete(key),()=>this.pending.delete(key));
  return this.wait(operation,signal);
 }
}
export const linkThumbnailCache=new LinkThumbnailCache();
