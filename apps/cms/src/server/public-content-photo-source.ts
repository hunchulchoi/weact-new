import 'server-only';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {PUBLIC_CONTENT_PHOTO_MAX_BYTES,type PublicContentPhotoInput,type PublicContentPhotoReceipt,type PublicContentPhotoResult} from '@/contracts/public-content-photo';
import {loadConfig} from './config';
import {PublicContentSourceError} from './public-content-source';
import {publicContentPhotoInput,publicContentPhotoJson,publicContentPhotoValue} from './public-content-photo-value';
type Fetcher=(input:string,init:RequestInit)=>Promise<Response>;
const MAX_JSON_BYTES=64*1024,unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503),conflict=()=>new PublicContentSourceError('CONFLICT',409);
function cancel(target:{cancel():Promise<unknown>}|null|undefined){try{if(target)void target.cancel().catch(()=>{});}catch{/* Cleanup never waits or exposes producer exceptions. */}}
/** Static WebP topology copied from the private preview validator. Independent
 * module avoids altering frozen auth/media paths. Exact RIFF/chunk bounds,
 * single image frame and consistent extended canvas/metadata flags are required.
 */
export function publicPhotoWebpStructure(bytes:Buffer):boolean{
 if(bytes.length<20||bytes.toString('latin1',0,4)!=='RIFF'||bytes.toString('latin1',8,12)!=='WEBP'||bytes.readUInt32LE(4)+8!==bytes.length)return false;
 let at=12,images=0,flags:number|undefined,canvasWidth=0,canvasHeight=0,frameWidth=0,frameHeight=0,frameType='';const seen=new Set<string>();
 while(at<bytes.length){
  if(at+8>bytes.length)return false;const type=bytes.toString('latin1',at,at+4),size=bytes.readUInt32LE(at+4),end=at+8+size+(size%2),payload=at+8;
  if(end>bytes.length||seen.has(type)||!['VP8 ','VP8L','VP8X','ALPH','ICCP','EXIF','XMP '].includes(type))return false;seen.add(type);
  if(type==='VP8X'){
   if(at!==12||size!==10||(bytes[payload]!&0xc3)!==0||bytes[payload+1]!==0||bytes[payload+2]!==0||bytes[payload+3]!==0)return false;
   flags=bytes[payload]!;canvasWidth=bytes.readUIntLE(payload+4,3)+1;canvasHeight=bytes.readUIntLE(payload+7,3)+1;
  }else if(type==='VP8 '||type==='VP8L'){
   if(++images!==1)return false;frameType=type;
   if(type==='VP8 '){if(size<10||(bytes[payload]!&1)!==0||bytes[payload+3]!==0x9d||bytes[payload+4]!==1||bytes[payload+5]!==0x2a)return false;frameWidth=bytes.readUInt16LE(payload+6)&0x3fff;frameHeight=bytes.readUInt16LE(payload+8)&0x3fff;}
   else{if(size<5||bytes[payload]!==0x2f)return false;const bits=bytes.readUInt32LE(payload+1);if(bits>>>29)return false;frameWidth=(bits&0x3fff)+1;frameHeight=((bits>>>14)&0x3fff)+1;}
  }else{
   if(flags===undefined||size===0)return false;
   if(type==='ALPH'){const header=bytes[payload]!;if(!(flags&0x10)||images||size<2||(header&0xc0)!==0||(header&3)>1||((header>>>4)&3)>1)return false;if((header&3)===0&&size!==1+canvasWidth*canvasHeight)return false;}
   else if(type==='ICCP'){if(!(flags&0x20)||images)return false;}else if(type==='EXIF'){if(!(flags&8)||images!==1)return false;}else if(type==='XMP '){if(!(flags&4)||images!==1)return false;}
  }
  if(size%2&&bytes[end-1]!==0)return false;at=end;
 }
 if(at!==bytes.length||images!==1||!frameWidth||!frameHeight)return false;
 if(flags!==undefined){if(canvasWidth!==frameWidth||canvasHeight!==frameHeight||!!(flags&0x20)!==seen.has('ICCP')||!!(flags&8)!==seen.has('EXIF')||!!(flags&4)!==seen.has('XMP '))return false;if(frameType==='VP8 '&&!!(flags&0x10)!==seen.has('ALPH'))return false;}
 return !(frameType==='VP8L'&&seen.has('ALPH'));
}
export class PublicContentPhotoSource{
 private readonly origin:string;
 constructor(origin:string,private readonly fetcher:Fetcher=fetch){this.origin=loadConfig({...process.env,WEACT_API_BASE_URL:origin}).sourceOrigin;}
 private async buffer(path:string,binary:boolean,signal:AbortSignal,expectedSize?:number):Promise<Uint8Array>{
  let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined;
  let canceledTarget:object|undefined,released=false;
  const cleanup=()=>{
   const target=reader??response?.body;
   if(target&&target!==canceledTarget){canceledTarget=target;cancel(target);}
   if(reader&&!released){released=true;try{reader.releaseLock();}catch{/* A blocked read cannot extend the caller deadline. */}}
  };
  signal.addEventListener('abort',cleanup,{once:true});
  try{
   if(signal.aborted)throw unavailable();response=await this.fetcher(this.origin+path,{method:'GET',headers:{Accept:binary?'image/webp':'application/json'},credentials:'omit',cache:'no-store',redirect:'error',signal});if(signal.aborted)throw unavailable();
   if([401,403,404].includes(response.status))throw new PublicContentSourceError('NOT_FOUND',404);if(response.status===400)throw new PublicContentSourceError('INVALID_REQUEST',400);if(response.status===409)throw conflict();
   if(response.status!==200||response.redirected||!(binary?/^image\/webp(?:\s*;|$)/i:/^application\/json(?:\s*;|$)/i).test(response.headers.get('content-type')??''))throw unavailable();
   const max=binary?PUBLIC_CONTENT_PHOTO_MAX_BYTES:MAX_JSON_BYTES,length=response.headers.get('content-length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>max||(binary&&Number(length)<12)||(expectedSize!==undefined&&Number(length)!==expectedSize)))throw unavailable();
   reader=response.body?.getReader();if(!reader)throw unavailable();const chunks:Uint8Array[]=[];let size=0;
   for(;;){const next=await reader.read();if(signal.aborted)throw unavailable();if(next.done)break;if(!(next.value instanceof Uint8Array))throw unavailable();size+=next.value.byteLength;if(size>max||(length!==null&&size>Number(length))||(expectedSize!==undefined&&size>expectedSize))throw unavailable();chunks.push(next.value.slice());}
   if((binary&&size<12)||(length!==null&&size!==Number(length))||(expectedSize!==undefined&&size!==expectedSize))throw unavailable();const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}return bytes;
  }finally{signal.removeEventListener('abort',cleanup);cleanup();}
 }
 private async metadata(input:PublicContentPhotoInput,signal:AbortSignal):Promise<PublicContentPhotoReceipt>{
  const bytes=await this.buffer('/wp-json/weact/v1/public-cms/contents/'+input.publicId+'/photo?'+new URLSearchParams({variant:input.variant}),false,signal);
  const value=publicContentPhotoValue(publicContentPhotoJson(bytes),input);if(value.documentVersion!==input.documentVersion)throw conflict();return value;
 }
 async read(value:PublicContentPhotoInput,external?:AbortSignal):Promise<PublicContentPhotoResult>{
  let input:PublicContentPhotoInput;try{input=Object.freeze(publicContentPhotoInput(value));}catch{throw new PublicContentSourceError('INVALID_REQUEST',400);}
  const controller=new AbortController(),signal=external?AbortSignal.any([controller.signal,external]):controller.signal;
  let rejectAbort!:(error:unknown)=>void;const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;}),abort=()=>rejectAbort(unavailable());if(signal.aborted)abort();else signal.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>controller.abort(),5000);
  const operation=(async()=>{
   if(signal.aborted)throw unavailable();const before=await this.metadata(input,signal);
   const path='/wp-json/weact/v1/cms-media/'+before.owner+'/'+before.attachment+'/'+before.uuid+'/v'+before.assetVersion+'/'+before.sha+'/'+before.variant+'.webp';
   const bytes=await this.buffer(path,true,signal,before.byteSize),buffer=Buffer.from(bytes),sha=createHash('sha256').update(bytes).digest('hex');
   if(sha!==before.sha||!publicPhotoWebpStructure(buffer))throw unavailable();
   const decoder=sharp(buffer,{limitInputPixels:40000000,failOn:'error',animated:false});let destroyed=false;const destroy=()=>{if(!destroyed){destroyed=true;try{decoder.destroy();}catch{/* Cleanup does not publish bytes or errors. */}}};
   signal.addEventListener('abort',destroy,{once:true});
   try{
    if(signal.aborted)throw unavailable();const meta=await decoder.metadata();if(signal.aborted)throw unavailable();
    if(meta.format!=='webp'||meta.width!==before.width||meta.height!==before.height||(meta.pages!==undefined&&meta.pages!==1))throw unavailable();
    // Force pixel decoding: dimensions in a header alone are not a valid image.
    const decoded=await decoder.raw().toBuffer({resolveWithObject:true});if(decoded.info.width!==before.width||decoded.info.height!==before.height)throw unavailable();
   }finally{signal.removeEventListener('abort',destroy);destroy();}
   if(signal.aborted)throw unavailable();const current=await this.metadata(input,signal);if(signal.aborted)throw unavailable();if(JSON.stringify(current)!==JSON.stringify(before))throw conflict();
   return {bytes,mime:'image/webp' as const,width:current.width,height:current.height,alt:current.alt,sha};
  })();
  try{return await Promise.race([operation,aborted]);}catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}finally{clearTimeout(timer);signal.removeEventListener('abort',abort);controller.abort();}
 }
}
