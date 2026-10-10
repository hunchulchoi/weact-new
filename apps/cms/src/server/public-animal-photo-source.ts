import 'server-only';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import type {PublicAnimalPhotoInput,PublicAnimalPhotoResult} from '@/contracts/public-animal-photo';
import type {PublicAnimalGalleryMetadata} from '@/contracts/public-animal-gallery';
import {publicAnimalGalleryValue} from './public-animal-gallery-value';
import {loadConfig} from './config';
import {publicAnimalDetailJson,publicAnimalDetailValue} from './public-animal-detail-value';
import {publicPhotoWebpStructure} from './public-content-photo-source';
import {PublicContentSourceError} from './public-content-source';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
const UUID='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}',idPattern=new RegExp('^'+UUID+'$');
const JSON_LIMIT=20*1024*1024+64*1024,IMAGE_LIMIT=20*1024*1024;
const unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
function integer(value:string):boolean{return /^[1-9][0-9]{0,15}$/.test(value)&&Number.isSafeInteger(Number(value));}
function input(value:PublicAnimalPhotoInput):PublicAnimalPhotoInput{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==(2+Number(Object.hasOwn(value,'position'))+Number(Object.hasOwn(value,'galleryVersion')))||!Object.hasOwn(value,'publicId')||!Object.hasOwn(value,'variant')||typeof value.publicId!=='string'||!idPattern.test(value.publicId)||!['card_320','card_640'].includes(value.variant)||(Object.hasOwn(value,'position')&&(typeof value.position!=='number'||!Number.isSafeInteger(value.position)||Object.is(value.position,-0)||value.position<0||value.position>39))||(Object.hasOwn(value,'galleryVersion')&&(!Object.hasOwn(value,'position')||typeof value.galleryVersion!=='string'||!/^[a-f0-9]{64}$/.test(value.galleryVersion))))throw new PublicContentSourceError('INVALID_REQUEST',400);
 return {...value};
}
/** Separate current-photo authority; plain animal DTOs do not carry photo grants. */
export class PublicAnimalPhotoSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 private async buffer(path:string,binary:boolean,signal:AbortSignal):Promise<Uint8Array>{
  let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,target:object|undefined,released=false;
  const cleanup=()=>{const current=reader??response?.body;if(current&&current!==target){target=current;try{void current.cancel().catch(()=>{});}catch{/* Bounded cleanup. */}}if(reader&&!released){released=true;try{reader.releaseLock();}catch{/* Ignored producer reads cannot hold the caller. */}}};
  signal.addEventListener('abort',cleanup,{once:true});
  try{
   if(signal.aborted)throw unavailable();response=await this.fetcher(this.origin+path,{method:'GET',headers:{Accept:binary?'image/webp':'application/json'},credentials:'omit',cache:'no-store',redirect:'error',signal});if(signal.aborted)throw unavailable();
   if([401,403,404].includes(response.status))throw new PublicContentSourceError('NOT_FOUND',404);if([400,422].includes(response.status))throw new PublicContentSourceError('INVALID_REQUEST',400);if(response.status===409)throw new PublicContentSourceError('CONFLICT',409);
   if(response.status!==200||response.redirected||!(binary?/^image\/webp(?:;|$)/i:/^application\/json(?:;|$)/i).test(response.headers.get('Content-Type')??''))throw unavailable();
   const max=binary?IMAGE_LIMIT:JSON_LIMIT,length=response.headers.get('Content-Length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>max))throw unavailable();
   reader=response.body?.getReader();if(!reader)throw unavailable();const chunks:Uint8Array[]=[];let size=0;
   for(;;){const chunk=await reader.read();if(signal.aborted)throw unavailable();if(chunk.done)break;if(!(chunk.value instanceof Uint8Array))throw unavailable();size+=chunk.value.byteLength;if(size>max||(length!==null&&size>Number(length)))throw unavailable();chunks.push(chunk.value.slice());}
   if(length!==null&&size!==Number(length)||binary&&size<12)throw unavailable();const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}return bytes;
  }finally{signal.removeEventListener('abort',cleanup);cleanup();}
 }
 private descriptor(raw:string,owner:string){
  const url=new URL(raw),match=new RegExp('^/wp-json/weact/v1/media/animal/('+UUID+')/([1-9][0-9]{0,15})/('+UUID+')/v([1-9][0-9]{0,15})/([a-f0-9]{64})/(card_320|card_640)\\.webp$').exec(url.pathname);
  if(![this.origin,'https://weact-new.devfor.link'].includes(url.origin)||url.username||url.password||url.search||url.hash||raw!==url.origin+url.pathname||!match||match[1]!==owner||!integer(match[2])||!integer(match[4]))throw unavailable();
  return {path:url.pathname,revision:match[2],asset:match[3],version:match[4],sha:match[5],variant:match[6]};
 }
 private async metadata(value:PublicAnimalPhotoInput,signal:AbortSignal){
  const wire=publicAnimalDetailJson(await this.buffer('/wp-json/weact/v1/animals/'+value.publicId,false,signal));publicAnimalDetailValue(wire,value.publicId);
  if(value.galleryVersion!==undefined&&createHash('sha256').update(JSON.stringify(wire)).digest('hex')!==value.galleryVersion)throw new PublicContentSourceError('CONFLICT',409);
  const gallery=(wire as {gallery:{url:string;width:number;height:number;alt:string;srcset:string}[]}).gallery,first=gallery[value.position??0];if(!first)throw new PublicContentSourceError('NOT_FOUND',404);
  const main=this.descriptor(first.url,value.publicId);if(main.variant!=='card_640'||first.width>640)throw unavailable();
  const candidates=first.srcset===''?[]:first.srcset.split(', ').map(entry=>{const match=/^(\S+) ([1-9][0-9]*)w$/.exec(entry);if(!match)throw unavailable();const descriptor=this.descriptor(match[1],value.publicId);if(descriptor.asset!==main.asset||descriptor.revision!==main.revision||descriptor.version!==main.version||Number(match[2])!==(descriptor.variant==='card_320'?Math.min(320,first.width):first.width))throw unavailable();return descriptor;});
  const selected=value.variant==='card_640'?main:candidates.find(item=>item.variant==='card_320');if(!selected)throw new PublicContentSourceError('NOT_FOUND',404);
  if(new Set(candidates.map(item=>item.variant)).size!==candidates.length)throw unavailable();
  return {wire,selected,width:value.variant==='card_640'?first.width:Math.min(320,first.width),height:value.variant==='card_640'?first.height:Math.min(320,first.width),alt:first.alt};
 }
 async gallery(publicId:string,external?:AbortSignal):Promise<PublicAnimalGalleryMetadata>{
  input({publicId,variant:'card_640'});
  const controller=new AbortController(),signal=external?AbortSignal.any([controller.signal,external]):controller.signal;
  let reject!:(error:unknown)=>void;const aborted=new Promise<never>((_,fail)=>{reject=fail;}),abort=()=>reject(unavailable());if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});const timer=setTimeout(()=>controller.abort(),5000);
  const read=async()=>{const wire=publicAnimalDetailJson(await this.buffer('/wp-json/weact/v1/animals/'+publicId,false,signal));const value=publicAnimalGalleryValue(wire,publicId,this.origin);return {wire,value};};
  const operation=(async()=>{const before=await read(),after=await read();if(signal.aborted)throw unavailable();if(JSON.stringify(before.wire)!==JSON.stringify(after.wire))throw new PublicContentSourceError('CONFLICT',409);return after.value;})();
  try{return await Promise.race([operation,aborted]);}catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}finally{clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort();}
 }
 async read(value:PublicAnimalPhotoInput,external?:AbortSignal):Promise<PublicAnimalPhotoResult>{
  const current=input(value),controller=new AbortController(),signal=external?AbortSignal.any([controller.signal,external]):controller.signal;
  let reject!:(error:unknown)=>void;const aborted=new Promise<never>((_,fail)=>{reject=fail;}),abort=()=>reject(unavailable());if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});const timer=setTimeout(()=>controller.abort(),5000);
  const operation=(async()=>{
   const before=await this.metadata(current,signal),bytes=await this.buffer(before.selected.path,true,signal),buffer=Buffer.from(bytes);
   if(createHash('sha256').update(bytes).digest('hex')!==before.selected.sha||!publicPhotoWebpStructure(buffer))throw unavailable();
   const decoder=sharp(buffer,{limitInputPixels:40000000,failOn:'error',animated:false});let destroyed=false;const destroy=()=>{if(!destroyed){destroyed=true;try{decoder.destroy();}catch{/* Abort cannot emit data. */}}};signal.addEventListener('abort',destroy,{once:true});
   try{if(signal.aborted)throw unavailable();const metadata=await decoder.metadata();if(signal.aborted||metadata.format!=='webp'||metadata.width!==before.width||metadata.height!==before.height||metadata.pages!==undefined&&metadata.pages!==1)throw unavailable();const decoded=await decoder.raw().toBuffer({resolveWithObject:true});if(decoded.info.width!==before.width||decoded.info.height!==before.height)throw unavailable();}finally{signal.removeEventListener('abort',destroy);destroy();}
   if(signal.aborted)throw unavailable();const after=await this.metadata(current,signal);if(signal.aborted)throw unavailable();if(JSON.stringify(before.wire)!==JSON.stringify(after.wire))throw new PublicContentSourceError('CONFLICT',409);
   return {bytes,mime:'image/webp' as const,width:after.width,height:after.height,alt:after.alt,sha:after.selected.sha};
  })();
  try{return await Promise.race([operation,aborted]);}catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}finally{clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort();}
 }
}
