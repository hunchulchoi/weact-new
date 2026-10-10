import 'server-only';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {AnimalSource} from './animal-source';
import {loadConfig} from './config';
import {selectSourceCookie} from './source-session';
import {CmsSourceError,type ValidatedSourceSession} from './wordpress-source';
import {animalId,animalVersion} from './animal-value';
import {animalPhotoIdentity,animalPhotosValue,type AnimalPhotoIdentity} from './animal-photo-value';
import {MAX_ANIMAL_PHOTO_RESPONSE_BYTES,type DomainAnimalPhotos,type DomainAnimalPhotoManifest} from '@/contracts/domain-animal-photos';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
const MAX_BYTES=20971520,MAX_JSON=MAX_ANIMAL_PHOTO_RESPONSE_BYTES;
const unavailable=()=>new CmsSourceError('SOURCE_UNAVAILABLE',503);
function sessionValue(s:ValidatedSourceSession|null):asserts s is ValidatedSourceSession{
 if(!s||!Number.isSafeInteger(s.actorId)||s.actorId<1||!Number.isSafeInteger(s.expiresAt)||s.expiresAt<=Date.now()||typeof s.cookie!=='string'||selectSourceCookie(s.cookie)!==s.cookie||typeof s.restNonce!=='string'||!/^[A-Za-z0-9]{10}$/.test(s.restNonce))throw new CmsSourceError('AUTH_REQUIRED',401);
}
function strictJson(bytes:Uint8Array):unknown{
 const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes),value:unknown=JSON.parse(text),stack:Set<string>[]=[];
 for(let i=0;i<text.length;i++){
  if(text[i]==='{'){stack.push(new Set());continue;}if(text[i]==='}'){stack.pop();continue;}if(text[i]!=='"')continue;
  const start=i++;for(;i<text.length;i++){if(text[i]==='\\'){i++;continue;}if(text[i]==='"')break;}
  let next=i+1;while(next<text.length&&/\s/.test(text[next]!))next++;if(text[next]!==':')continue;
  const key=JSON.parse(text.slice(start,i+1)) as string,current=stack.at(-1);if(!current||current.has(key))throw unavailable();current.add(key);
 }
 return value;
}
function webpStructure(bytes:Buffer):boolean{
 if(bytes.length<20||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP'||bytes.readUInt32LE(4)+8!==bytes.length)return false;
 let at=12,images=0,flags:number|undefined,canvasWidth=0,canvasHeight=0,frameWidth=0,frameHeight=0,frameType='';const seen=new Set<string>();
 while(at<bytes.length){
  if(at+8>bytes.length)return false;const type=bytes.toString('ascii',at,at+4),size=bytes.readUInt32LE(at+4),end=at+8+size+(size%2),payload=at+8;
  if(end>bytes.length||seen.has(type)||!['VP8 ','VP8L','VP8X','ALPH','ICCP','EXIF','XMP '].includes(type))return false;
  seen.add(type);
  if(type==='VP8X'){
   if(at!==12||size!==10||(bytes[payload]!&0xc3)!==0||bytes[payload+1]!==0||bytes[payload+2]!==0||bytes[payload+3]!==0)return false;
   flags=bytes[payload]!;canvasWidth=bytes.readUIntLE(payload+4,3)+1;canvasHeight=bytes.readUIntLE(payload+7,3)+1;
  }else if(type==='VP8 '||type==='VP8L'){
   if(++images!==1)return false;frameType=type;
   if(type==='VP8 '){
    if(size<10||(bytes[payload]!&1)!==0||bytes[payload+3]!==0x9d||bytes[payload+4]!==1||bytes[payload+5]!==0x2a)return false;
    frameWidth=bytes.readUInt16LE(payload+6)&0x3fff;frameHeight=bytes.readUInt16LE(payload+8)&0x3fff;
   }else{
    if(size<5||bytes[payload]!==0x2f)return false;const bits=bytes.readUInt32LE(payload+1);if(bits>>>29)return false;
    frameWidth=(bits&0x3fff)+1;frameHeight=((bits>>>14)&0x3fff)+1;
   }
  }else{
   if(flags===undefined||size===0)return false;
   if(type==='ALPH'){
    const header=bytes[payload]!;if(!(flags&0x10)||images||size<2||(header&0xc0)!==0||(header&3)>1||((header>>>4)&3)>1)return false;
    if((header&3)===0&&size!==1+canvasWidth*canvasHeight)return false;
   }else if(type==='ICCP'){if(!(flags&0x20)||images)return false;}
   else if(type==='EXIF'){if(!(flags&8)||images!==1)return false;}
   else if(type==='XMP '){if(!(flags&4)||images!==1)return false;}
  }
  if(size%2&&bytes[end-1]!==0)return false;at=end;
 }
 if(at!==bytes.length||images!==1||!frameWidth||!frameHeight)return false;
 if(flags!==undefined){
  if(canvasWidth!==frameWidth||canvasHeight!==frameHeight||!!(flags&0x20)!==seen.has('ICCP')||!!(flags&8)!==seen.has('EXIF')||!!(flags&4)!==seen.has('XMP '))return false;
  if(frameType==='VP8 '&&!!(flags&0x10)!==seen.has('ALPH'))return false;
 }
 return !(frameType==='VP8L'&&seen.has('ALPH'));
}
function matchingManifest(page:DomainAnimalPhotos,i:AnimalPhotoIdentity):DomainAnimalPhotoManifest|undefined{
 const photo=page.items.find(p=>p.assetId===i.assetId);
 const manifest=photo?.assetVersion===i.assetVersion&&photo.processingStatus==='ready'?photo.variants?.[i.variant]:undefined;
 return manifest?.sha===i.sha?manifest:undefined;
}
export class AnimalPhotoSource{
 private readonly origin:string;private readonly animals:AnimalSource;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;this.animals=new AnimalSource(this.origin,fetcher);}
 authenticate(header:string|null){return this.animals.authenticate(header);}
 private async request<T>(path:string,session:ValidatedSourceSession,binary:boolean,validate:(bytes:Uint8Array)=>Promise<T>|T):Promise<T>{
  const controller=new AbortController();let reader:ReadableStreamDefaultReader<Uint8Array>|undefined,response:Response|undefined;
  let timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
  const operation=(async()=>{
   response=await this.fetcher(this.origin+path,{method:'GET',headers:{Accept:binary?'image/webp':'application/json',Cookie:session.cookie,'X-WP-Nonce':session.restNonce},redirect:'error',cache:'no-store',signal:controller.signal});
   if(controller.signal.aborted){if(response.body&&!response.body.locked){try{void response.body.cancel().catch(()=>{});}catch{/* An ignored-abort fetch must not retain its late body. */}}throw unavailable();}
   const errors={401:'AUTH_REQUIRED',403:'FORBIDDEN',404:'NOT_FOUND',409:'CONFLICT'} as const;
   if(response.status in errors)throw new CmsSourceError(errors[response.status as keyof typeof errors],response.status);
   if(response.status!==200||response.redirected||!(binary?/^image\/webp(?:\s*;|$)/i:/^application\/json(?:;|$)/i).test(response.headers.get('content-type')??''))throw unavailable();
   // fetch exposes decoded bytes while Content-Length describes the encoded wire body.
   const encoding=response.headers.get('content-encoding')?.trim().toLowerCase();
   if(encoding!==undefined&&!['identity','gzip','br','deflate'].includes(encoding))throw unavailable();
   const compressed=encoding!==undefined&&encoding!=='identity';
   const length=response.headers.get('content-length'),max=binary?MAX_BYTES:MAX_JSON;
   if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>max||(binary&&!compressed&&Number(length)<12)))throw unavailable();
   reader=response.body?.getReader();if(!reader)throw unavailable();let size=0;const chunks:Uint8Array[]=[];
   for(;;){const next=await reader.read();if(controller.signal.aborted)throw unavailable();if(next.done)break;if(!(next.value instanceof Uint8Array))throw unavailable();size+=next.value.byteLength;if(size>max||(!compressed&&length!==null&&size>Number(length)))throw unavailable();chunks.push(next.value);}
   if((binary&&size<12)||(!compressed&&length!==null&&size!==Number(length)))throw unavailable();const bytes=new Uint8Array(size);let at=0;for(const part of chunks){bytes.set(part,at);at+=part.length;}
   const value=await validate(bytes);if(controller.signal.aborted)throw unavailable();if(session.expiresAt<=Date.now())throw new CmsSourceError('AUTH_REQUIRED',401);return value;
  })();
  try{return await Promise.race([operation,deadline]);}catch(error){if(error instanceof CmsSourceError)throw error;throw unavailable();}
  finally{clearTimeout(timer);controller.abort();if(reader){void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{/* Never wait for a transport cancellation. */}}else if(response?.body){void response.body.cancel().catch(()=>{});}}
 }
 async list(session:ValidatedSourceSession|null,id:string,version:number):Promise<DomainAnimalPhotos>{
  sessionValue(session);if(!animalId(id)||!animalVersion(version))throw new CmsSourceError('INVALID_REQUEST',400);
  return this.request('/wp-json/weact/v1/next-cms/animals/'+id+'/photos?version='+version,session,false,bytes=>animalPhotosValue(strictJson(bytes),id,version));
 }
 async bytes(session:ValidatedSourceSession|null,id:string,version:number,assetId:string,assetVersion:number,variant:string,sha:string):Promise<{bytes:Uint8Array;mime:'image/webp'}>{
  sessionValue(session);let i:AnimalPhotoIdentity;try{i=animalPhotoIdentity(id,version,assetId,assetVersion,variant,sha);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
  const page=await this.list(session,id,version),photo=page.items.find(item=>item.assetId===i.assetId);
  if(!photo||photo.processingStatus!=='ready')throw new CmsSourceError('NOT_FOUND',404);
  const approved=matchingManifest(page,i);if(!approved)throw new CmsSourceError('CONFLICT',409);
  const query=new URLSearchParams({version:String(version),asset_version:String(assetVersion),variant:i.variant,sha});
  const bytes=await this.request('/wp-json/weact/v1/next-cms/animals/'+id+'/photos/'+assetId+'?'+query,session,true,async bytes=>{
   const buffer=Buffer.from(bytes);if(bytes.length!==approved.byteSize||createHash('sha256').update(bytes).digest('hex')!==sha||!webpStructure(buffer))throw unavailable();
   const meta=await sharp(buffer,{limitInputPixels:40000000,failOn:'error',animated:false}).metadata();
   if(meta.format!=='webp'||meta.width!==approved.width||meta.height!==approved.height||(meta.pages!==undefined&&meta.pages!==1))throw unavailable();
   return bytes;
  });
  const currentPage=await this.list(session,id,version),currentPhoto=currentPage.items.find(item=>item.assetId===i.assetId);
  const current=matchingManifest(currentPage,i);
  if(!currentPhoto||Object.hasOwn(photo,'caption')!==Object.hasOwn(currentPhoto,'caption')||photo.caption!==currentPhoto.caption)throw new CmsSourceError('CONFLICT',409);
  if(!current||current.width!==approved.width||current.height!==approved.height||current.byteSize!==approved.byteSize)throw new CmsSourceError('CONFLICT',409);
  sessionValue(session);return {bytes,mime:'image/webp'};
 }
}
