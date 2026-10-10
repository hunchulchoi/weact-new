import 'server-only';
import sharp from 'sharp';
const MAX_BYTES=2*1024*1024,MAX_PIXELS=16_000_000;
export class LinkThumbnailImageError extends Error {
 constructor(){super('링크 사진의 형식을 확인할 수 없습니다.');this.name='LinkThumbnailImageError';}
}
const crcTable=Array.from({length:256},(_,value)=>{let crc=value;for(let n=0;n<8;n++)crc=(crc&1)?0xedb88320^(crc>>>1):crc>>>1;return crc>>>0;});
function crc32(bytes:Buffer,start:number,end:number):number {
 let crc=0xffffffff;for(let at=start;at<end;at++)crc=crcTable[(crc^bytes[at]!)&255]!^(crc>>>8);return (crc^0xffffffff)>>>0;
}
/** Strict whole-container boundaries prevent a permissive decoder from ignoring trailing payloads. */
function png(bytes:Buffer):boolean {
 if(bytes.length<33 || !bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return false;
 let at=8,header=false,data=false,dataEnded=false;
 while(at+12<=bytes.length){
  const length=bytes.readUInt32BE(at),end=at+12+length;if(end>bytes.length)return false;
  const type=bytes.toString('ascii',at+4,at+8);if(!/^[A-Za-z]{4}$/.test(type) || crc32(bytes,at+4,end-4)!==bytes.readUInt32BE(end-4))return false;
  if(!header){if(type!=='IHDR' || length!==13)return false;header=true;}
  else if(type==='IHDR')return false;
  if(['acTL','fcTL','fdAT'].includes(type))return false;
  if(type==='IDAT'){if(dataEnded)return false;data=true;}else if(data)dataEnded=true;
  if(type==='IEND')return length===0 && data && end===bytes.length;
  if(/^[A-Z]/.test(type) && !['IHDR','PLTE','IDAT'].includes(type))return false;
  at=end;
 }
 return false;
}
function jpeg(bytes:Buffer):boolean {
 if(bytes.length<4 || bytes[0]!==0xff || bytes[1]!==0xd8)return false;
 let at=2,scan=false;
 while(at<bytes.length){
  if(bytes[at++]!==0xff)return false;while(bytes[at]===0xff)at++;
  const marker=bytes[at++];if(marker===undefined)return false;
  if(marker===0xd9)return scan && at===bytes.length;
  if(marker===0xd8 || marker===0 || (marker>=0xd0 && marker<=0xd7))return false;
  if(marker===1)continue;
  if(at+2>bytes.length)return false;
  const length=bytes.readUInt16BE(at);if(length<2 || at+length>bytes.length)return false;at+=length;
  if(marker!==0xda)continue;
  scan=true;
  while(at<bytes.length){
   if(bytes[at]!==0xff){at++;continue;}
   const next=bytes[at+1];if(next===0 || (next!==undefined && next>=0xd0 && next<=0xd7)){at+=2;continue;}
   if(next===0xff){at++;continue;}break;
  }
 }
 return false;
}
function webp(bytes:Buffer):boolean {
 if(bytes.length<20 || bytes.toString('ascii',0,4)!=='RIFF' || bytes.toString('ascii',8,12)!=='WEBP' || bytes.readUInt32LE(4)+8!==bytes.length)return false;
 let at=12,images=0;const seen=new Set<string>();
 while(at+8<=bytes.length){
  const type=bytes.toString('ascii',at,at+4),size=bytes.readUInt32LE(at+4),end=at+8+size+(size&1);
  if(end>bytes.length || seen.has(type) || !['VP8 ','VP8L','VP8X','ALPH','ICCP','EXIF','XMP '].includes(type))return false;
  seen.add(type);if((size&1) && bytes[end-1]!==0)return false;
  if(type==='VP8X' && (at!==12 || size!==10 || (bytes[at+8]!&0xc3)!==0))return false;
  if(type==='VP8 ' || type==='VP8L'){if(size===0)return false;images++;}
  at=end;
 }
 return at===bytes.length && images===1;
}
/**
 * 3s covers metadata, queue waiting and output. libvips also has a 3s processing timeout.
 * Aborting/destroying the JS pipeline cannot hard-preempt every native decoder operation;
 * byte/pixel limits and the cache's four shared slots remain essential resource bounds.
 */
export async function normalizeLinkThumbnail(bytes:Uint8Array,mime:string,signal?:AbortSignal):Promise<Uint8Array> {
 let pipeline:ReturnType<typeof sharp>|undefined,timer:ReturnType<typeof setTimeout>|undefined;
 const controller=new AbortController(),stop=()=>controller.abort();
 signal?.addEventListener('abort',stop,{once:true});if(signal?.aborted)stop();
 const wait=<T>(operation:Promise<T>)=>new Promise<T>((resolve,reject)=>{
  const abort=()=>{pipeline?.destroy();reject(new LinkThumbnailImageError());};
  controller.signal.addEventListener('abort',abort,{once:true});
  operation.then(resolve,reject).finally(()=>controller.signal.removeEventListener('abort',abort)).catch(()=>{});
  if(controller.signal.aborted)abort();
 });
 try{
  if(!(bytes instanceof Uint8Array) || bytes.byteLength===0 || bytes.byteLength>MAX_BYTES || controller.signal.aborted)throw new LinkThumbnailImageError();
  timer=setTimeout(stop,3000);timer.unref?.();
  const input=Buffer.from(bytes),format=mime==='image/jpeg'?'jpeg':mime==='image/png'?'png':mime==='image/webp'?'webp':null;
  if(!format || !(format==='png'?png(input):format==='jpeg'?jpeg(input):webp(input)))throw new LinkThumbnailImageError();
  pipeline=sharp(input,{failOn:'warning',limitInputPixels:MAX_PIXELS,limitInputChannels:4,unlimited:false,sequentialRead:true}).timeout({seconds:3});
  const metadata=await wait(pipeline.metadata());
  if(metadata.format!==format || !metadata.width || !metadata.height || metadata.width>8192 || metadata.height>8192
   || metadata.width*metadata.height>MAX_PIXELS || (metadata.pages??1)!==1 || metadata.delay || metadata.loop!==undefined)throw new LinkThumbnailImageError();
  const result=await wait(pipeline.autoOrient().resize({width:960,height:960,fit:'inside',withoutEnlargement:true}).webp({quality:80,effort:3}).toBuffer({resolveWithObject:true}));
  if(controller.signal.aborted || result.info.format!=='webp' || result.info.width>960 || result.info.height>960 || result.data.length>MAX_BYTES || !webp(result.data))throw new LinkThumbnailImageError();
  return new Uint8Array(result.data);
 }catch{throw new LinkThumbnailImageError();}
 finally{if(timer)clearTimeout(timer);signal?.removeEventListener('abort',stop);pipeline?.destroy();}
}
