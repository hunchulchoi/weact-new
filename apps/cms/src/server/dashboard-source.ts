import 'server-only';
import type {AnimalDashboardSummary,CmsDashboard,DashboardContentCard,DashboardAnimalCard,DashboardContentMode} from '@/contracts/dashboard';
import type {CmsResource} from '@/contracts/cms';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {AnimalSource} from './animal-source';
import {WordPressSource,CmsSourceError,type ValidatedSourceSession} from './wordpress-source';
import {animalNameJson} from './animal-name-json';
import {animalRecord} from './animal-value';
import {utcSeconds} from './visibility-input';
import {dashboardSelection} from './dashboard-selection';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
const COUNT_KEYS=['total','inCare','adopted','underReview','recruiting'] as const;
const MAX_BYTES=16384;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
const safe=(error:unknown)=>error instanceof CmsSourceError?error:unavailable();
function authority(error:unknown):void{const e=safe(error);if(e.status===401||e.status===403)throw e;}
function summaryValue(bytes:Uint8Array):AnimalDashboardSummary{
 const raw=animalNameJson(bytes),text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 // JSON.parse erases the distinction between native integer and floating-point tokens.
 for(let i=0;i<text.length;i++){
  if(text[i]!=='"')continue;const start=i++;for(;i<text.length;i++){if(text[i]==='\\'){i++;continue;}if(text[i]==='"')break;}
  let next=i+1;while(/[ \t\r\n]/.test(text[next]??'!'))next++;
  if(text[next]!==':')continue;const key=JSON.parse(text.slice(start,i+1)) as string;
  if(COUNT_KEYS.includes(key as typeof COUNT_KEYS[number])&&!/^[ \t\r\n]*(?:0|[1-9][0-9]*)[ \t\r\n]*(?=[,}])/.test(text.slice(next+1)))throw unavailable();
 }
 const row=animalRecord(raw,['counts','asOf']);
 const hasRecruiting=row.counts!==null&&typeof row.counts==='object'&&Object.hasOwn(row.counts,'recruiting');
 const keys=hasRecruiting?[...COUNT_KEYS]:COUNT_KEYS.slice(0,4),counts=animalRecord(row.counts,keys);
 for(const key of keys)if(!Number.isSafeInteger(counts[key])||(counts[key] as number)<0)throw unavailable();
 if(keys.slice(1).some(key=>(counts[key] as number)>(counts.total as number)))throw unavailable();
 const asOf=utcSeconds(row.asOf);if(asOf.startsWith('0000-'))throw unavailable();
 return {counts:{total:counts.total as number,inCare:counts.inCare as number,adopted:counts.adopted as number,underReview:counts.underReview as number,...(hasRecruiting?{recruiting:counts.recruiting as number}:{})},asOf};
}
/** Read-only aggregation of independently authorized CMS and animal sources. */
export class CmsDashboardSource{
 private readonly origin:string;
 private readonly cms:WordPressSource;
 private readonly animals:AnimalSource;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;this.cms=new WordPressSource(this.origin,fetcher);this.animals=new AnimalSource(this.origin,fetcher);}
 private async summary(session:ValidatedSourceSession):Promise<AnimalDashboardSummary>{
  const controller=new AbortController();let reader:ReadableStreamDefaultReader<Uint8Array>|undefined,timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
  const operation=(async()=>{
   const response=await this.fetcher(this.origin+'/wp-json/weact/v1/next-cms/animal-dashboard',{method:'GET',headers:{Accept:'application/json',Cookie:session.cookie,'X-WP-Nonce':session.restNonce},cache:'no-store',redirect:'error',signal:controller.signal});
   if(controller.signal.aborted)throw unavailable();
   if(response.status===401||response.status===403)throw new CmsSourceError(response.status===401?'AUTH_REQUIRED':'FORBIDDEN',response.status);
   if(response.status!==200||response.redirected||!/^application\/json(?:;|$)/i.test(response.headers.get('Content-Type')??''))throw unavailable();
   const length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_BYTES))throw unavailable();
   reader=response.body?.getReader();if(!reader)throw unavailable();const chunks:Uint8Array[]=[];let size=0;
   for(;;){const part=await reader.read();if(controller.signal.aborted)throw unavailable();if(part.done)break;size+=part.value.byteLength;if(size>MAX_BYTES)throw unavailable();chunks.push(part.value);}
   if(length!==null&&size!==Number(length))throw unavailable();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
   return summaryValue(bytes);
  })();
  try{return await Promise.race([operation,deadline]);}catch(error){throw safe(error);}
  finally{clearTimeout(timer);controller.abort();if(reader){void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{/* Do not await untrusted cancellation. */}}}
 }
 private async content(session:ValidatedSourceSession,resources:CmsResource[],mode:DashboardContentMode):Promise<DashboardContentCard[]>{
  const cards:DashboardContentCard[]=[];
  // Each batch completes before another is sent, including permission failures.
  for(let offset=0;offset<resources.length;offset+=2){
   const batch=resources.slice(offset,offset+2),results=await Promise.allSettled(batch.map(resource=>this.cms.items(session,{resource:resource.id,page:1,perPage:5,q:'',status:mode==='published'?'publish':'all',sort:mode==='published'?'published_desc':'modified_desc'})));
   for(let i=0;i<results.length;i++){const result=results[i]!,resource=batch[i]!;if(result.status==='rejected'){authority(result.reason);cards.push({resource:resource.id,label:resource.label,status:'unavailable'});}else if(mode==='published'&&result.value.items.some(item=>item.status!=='publish'))cards.push({resource:resource.id,label:resource.label,status:'unavailable'});else cards.push({resource:resource.id,label:resource.label,status:'ready',total:result.value.total,items:result.value.items});}
  }
  return cards;
 }
 async load(header:string|null,mode:DashboardContentMode='modified'):Promise<CmsDashboard>{
  dashboardSelection({content:mode});
  const cookie=selectSourceCookie(header);if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const [cmsAuth,animalAuth]=await Promise.allSettled([this.cms.authenticate(cookie),this.animals.authenticate(cookie)]);
  const initialErrors=[cmsAuth,animalAuth].filter(result=>result.status==='rejected').map(result=>safe((result as PromiseRejectedResult).reason));
  const revoked=initialErrors.find(error=>error.status===401);if(revoked)throw revoked;
  if(cmsAuth.status==='rejected'&&animalAuth.status==='rejected')throw initialErrors.every(error=>error.status===403)?new CmsSourceError('FORBIDDEN',403):unavailable();
  if(cmsAuth.status==='fulfilled'&&animalAuth.status==='fulfilled'&&cmsAuth.value.actorId!==animalAuth.value.session.actorId)throw unavailable();
  let workspace:Awaited<ReturnType<WordPressSource['workspace']>>|undefined;
  if(cmsAuth.status==='fulfilled'){try{workspace=await this.cms.workspace(cmsAuth.value);}catch(error){authority(error);}}
  const resources=workspace?.resources.filter(resource=>resource.type==='stories'&&resource.operations.view).slice(0,5)??[];
  const [animalResult,contentResult]=await Promise.allSettled([
   animalAuth.status==='fulfilled'?this.summary(animalAuth.value.session):Promise.resolve(null),
   cmsAuth.status==='fulfilled'?this.content(cmsAuth.value,resources,mode):Promise.resolve([]),
  ]);
  let animalCard:DashboardAnimalCard|null=null;
  if(animalResult.status==='rejected'){authority(animalResult.reason);animalCard={status:'unavailable'};}else if(animalResult.value)animalCard={status:'ready',...animalResult.value};
  if(contentResult.status==='rejected')throw safe(contentResult.reason);
  const final=await Promise.allSettled([
   cmsAuth.status==='fulfilled'?this.cms.authenticate(cookie):Promise.resolve(null),
   animalAuth.status==='fulfilled'?this.animals.authenticate(cookie):Promise.resolve(null),
  ]);
  // A late failure of any previously authorized source discards every buffered card.
  const finalErrors=final.filter(result=>result.status==='rejected').map(result=>safe((result as PromiseRejectedResult).reason));
  if(finalErrors.length)throw finalErrors.find(error=>error.status===401)??finalErrors.find(error=>error.status===403)??finalErrors[0]!;
  const freshCms=final[0] as PromiseFulfilledResult<ValidatedSourceSession|null>,freshAnimal=final[1] as PromiseFulfilledResult<Awaited<ReturnType<AnimalSource['authenticate']>>|null>;
  let actorLabel=workspace?.actor.label??(animalAuth.status==='fulfilled'?animalAuth.value.actorLabel:undefined);
  if(cmsAuth.status==='fulfilled'){
   if(!freshCms.value||freshCms.value.actorId!==cmsAuth.value.actorId)throw unavailable();
   const current=await this.cms.workspace(freshCms.value);
   actorLabel??=current.actor.label;
   if(workspace){
    if(current.actor.id!==workspace.actor.id||current.actor.label!==workspace.actor.label)throw unavailable();
    if(JSON.stringify(current.resources)!==JSON.stringify(workspace.resources))throw new CmsSourceError('FORBIDDEN',403);
   }
  }
  if(animalAuth.status==='fulfilled'&&(!freshAnimal.value||freshAnimal.value.session.actorId!==animalAuth.value.session.actorId||freshAnimal.value.actorLabel!==animalAuth.value.actorLabel))throw unavailable();
  if(actorLabel===undefined)throw unavailable();
  return {actorLabel,asOf:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),timeZone:'Asia/Seoul',animals:animalCard,content:contentResult.value,contentMode:mode,donations:{status:'not_connected'}};
 }
}
