import 'server-only';
import {createHash} from 'node:crypto';
import {normalizeLinkCard} from '@/lib/link-card';
import type {LinkMetadataResult} from '@/contracts/link-metadata';
import {fetchPublicHtml,fetchYoutubeOembed} from './link-metadata-fetch';
import {extractLinkMetadata,extractLinkThumbnailCandidate} from './link-metadata-parse';
import {RESOURCE_IDS} from './source-contract';
export class LinkMetadataError extends Error {
  constructor(public readonly status:400|422|429|503,public readonly code='LINK_METADATA_UNAVAILABLE'){
    super(status===429?'링크 정보 요청이 많습니다. 잠시 후 다시 시도해 주세요.':status===400?'요청 형식을 확인해 주세요.':'링크 정보를 가져올 수 없습니다.');
  }
}
export type LinkMetadataIdentity={actorId:number;resource:string;id:string;version:string;url:string};
type Dependencies={now?:()=>number;fetch?:(url:string,signal?:AbortSignal,options?:{beforeRequest?:(hostname:string,hopIndex:number)=>void})=>Promise<{url:string;html:string}>;youtube?:(videoId:string,signal?:AbortSignal,options?:{beforeRequest?:(hostname:string,hopIndex:number)=>void})=>Promise<{title:string;thumbnailUrl:string|null}>;extract?:(html:string,url:string,fetchedAt:string)=>LinkMetadataResult};
type Collected={metadata:LinkMetadataResult;imageUrl:string|null};
type Counter={until:number;count:number};
/** Process-local bounds are conservative. Active quotas are never evicted to admit new identities. */
export class LinkMetadataService {
  private readonly now:()=>number;private readonly fetcher:NonNullable<Dependencies['fetch']>;private readonly youtube:NonNullable<Dependencies['youtube']>;private readonly extract:NonNullable<Dependencies['extract']>;
  private readonly actors=new Map<number,Counter>();private readonly domains=new Map<string,Counter>();private global:Counter={until:0,count:0};
  private readonly cache=new Map<string,{until:number;value:Collected}>();private readonly pending=new Map<string,Promise<Collected>>();
  constructor(deps:Dependencies={}){this.now=deps.now??Date.now;this.fetcher=deps.fetch??fetchPublicHtml;this.youtube=deps.youtube??fetchYoutubeOembed;this.extract=deps.extract??extractLinkMetadata;}
  private quota(actor:number,domain:string,now:number):void {
    for(const [key,value]of this.actors)if(value.until<=now)this.actors.delete(key);
    for(const [key,value]of this.domains)if(value.until<=now)this.domains.delete(key);
    if(this.global.until<=now)this.global={until:now+60000,count:0};
    const a=this.actors.get(actor),d=this.domains.get(domain);
    if((!a&&this.actors.size>=256)||(!d&&this.domains.size>=256)||(a?.count??0)>=20||(d?.count??0)>=20||this.global.count>=60)throw new LinkMetadataError(429,'RATE_LIMITED');
    this.actors.set(actor,{until:a?.until??now+60000,count:(a?.count??0)+1});this.domains.set(domain,{until:d?.until??now+60000,count:(d?.count??0)+1});this.global.count++;
  }
  private redirectQuota(hostname:string):void {
    const now=this.now();for(const [key,value]of this.domains)if(value.until<=now)this.domains.delete(key);
    const d=this.domains.get(hostname);if((!d&&this.domains.size>=256)||(d?.count??0)>=20)throw new LinkMetadataError(429,'RATE_LIMITED');
    this.domains.set(hostname,{until:d?.until??now+60000,count:(d?.count??0)+1});
  }
  private async wait(operation:Promise<Collected>,signal?:AbortSignal):Promise<Collected>{
    if(!signal)return {...await operation};
    let rejectAbort!:(error:LinkMetadataError)=>void;const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
    const abort=()=>rejectAbort(new LinkMetadataError(503));signal.addEventListener('abort',abort,{once:true});
    try{if(signal.aborted)throw new LinkMetadataError(503);return {...await Promise.race([operation,aborted])};}
    finally{signal.removeEventListener('abort',abort);}
  }
  private async collect(input:LinkMetadataIdentity,signal?:AbortSignal):Promise<Collected>{
    const card=normalizeLinkCard(input.url,'링크');
    if(!card || !RESOURCE_IDS.includes(input.resource as typeof RESOURCE_IDS[number]) || !Number.isSafeInteger(input.actorId) || input.actorId<1 || !/^wp:[1-9][0-9]{0,14}$/.test(input.id) || !/^sha256:[a-f0-9]{64}$/.test(input.version))throw new LinkMetadataError(400,'INVALID_REQUEST');
    signal?.throwIfAborted();const now=this.now();this.quota(input.actorId,card.source,now);
    const key=createHash('sha256').update(JSON.stringify([input.actorId,input.resource,input.id,input.version,card.url])).digest('hex');
    for(const [key,item]of this.cache)if(item.until<=now)this.cache.delete(key);
    const cached=this.cache.get(key);if(cached)return {...cached.value};
    const existing=this.pending.get(key);if(existing)return this.wait(existing,signal);
    if(this.pending.size>=4)throw new LinkMetadataError(429,'RATE_LIMITED');
    // The coalesced operation has its own timeout. One caller abort cannot cancel another caller's work.
    const operation=(async()=>{
      try{
        const signal=AbortSignal.timeout(10000),options={beforeRequest:(host:string,hop:number)=>{if(hop>0)this.redirectQuota(host);}};
        let result:LinkMetadataResult,imageUrl:string|null;
        if(card.provider==='youtube' && card.videoId){
          const fetched=await this.youtube(card.videoId,signal,options);
          const title=fetched.title.replace(/[\t\r\n]/g,' ');
          if(!title.isWellFormed() || /[\p{Cc}\p{Bidi_Control}\ufffd<>]/u.test(title) || /\[(?:\/?[a-z][\w-]*)(?:\s|\])/i.test(title))throw new LinkMetadataError(422);
          const normalizedTitle=title.normalize('NFC').trim().replace(/\s+/gu,' ');
          if(!normalizedTitle || normalizedTitle.length>300)throw new LinkMetadataError(422);
          const thumbnail=fetched.thumbnailUrl;
          if(thumbnail!==null){let safe=false;try{const parsed=new URL(thumbnail);safe=parsed.href===thumbnail && parsed.protocol==='https:' && parsed.hostname==='i.ytimg.com' && !parsed.port && !parsed.username && !parsed.password && !parsed.hash && !parsed.search && new RegExp(`^/vi/${card.videoId}/[A-Za-z0-9._-]+\\.(?:jpe?g|png|webp)$`,'i').test(parsed.pathname);}catch{/* Keep invalid metadata out of the thumbnail pipeline. */}if(!safe)throw new LinkMetadataError(422);}
          result={url:card.url,title:normalizedTitle,description:null,source:card.source,provider:'youtube',videoId:card.videoId,fetchedAt:new Date(this.now()).toISOString()};imageUrl=thumbnail;
        }else{
          const fetched=await this.fetcher(card.url,signal,options);
          try{result=this.extract(fetched.html,fetched.url,new Date(this.now()).toISOString());}catch{throw new LinkMetadataError(422);}
          imageUrl=extractLinkThumbnailCandidate(fetched.html,fetched.url);
        }
        if(this.cache.size>=256)this.cache.delete(this.cache.keys().next().value!);
        const collected={metadata:{...result},imageUrl};
        this.cache.set(key,{until:this.now()+600000,value:collected});return collected;
      }catch(error){if(error instanceof LinkMetadataError)throw error;throw new LinkMetadataError(503);}
    })();
    this.pending.set(key,operation);
    // Caller cancellation stops only its waiter; the shared slot remains occupied until work settles.
    void operation.then(()=>{this.pending.delete(key);},()=>{this.pending.delete(key);});
    return this.wait(operation,signal);
  }
  async get(input:LinkMetadataIdentity,signal?:AbortSignal):Promise<LinkMetadataResult>{return {...(await this.collect(input,signal)).metadata};}
  async getThumbnailCandidate(input:LinkMetadataIdentity,signal?:AbortSignal):Promise<string|null>{return (await this.collect(input,signal)).imageUrl;}
}
export const linkMetadataService=new LinkMetadataService();
