import 'server-only';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {GetObjectCommand,S3Client} from '@aws-sdk/client-s3';
import type {PublicContentPhotoInput,PublicContentPhotoResult} from '@/contracts/public-content-photo';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {PostgresLegacyPublicReadRepository,type LegacyPublicContentPhotoManifest,type LegacyPublicMediaIdentity,type LegacyPublicMediaManifest,type LegacyPublicSqlPool} from '@/infrastructure/postgres-legacy-public-read-repository';
import {parseS3ObjectStoreConfig,type S3ObjectResponse} from '@/infrastructure/s3-object-store';
import {PublicContentSourceError} from './public-content-error';
import {publicContentPhotoInput} from './public-content-photo-value';
import type {LegacyPublicPhotoRepository} from '../infrastructure/postgres-legacy-public-read-repository';
const MAX_BYTES=20*1024*1024,unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503),conflict=()=>new PublicContentSourceError('CONFLICT',409);
type ObjectReader=(input:{bucket:string;key:string;signal:AbortSignal})=>Promise<S3ObjectResponse>;
type Dependencies={pool?:LegacyPublicSqlPool;repository?:Partial<Pick<LegacyPublicPhotoRepository,'contentPhoto'|'legacyMedia'>>;readObject?:ObjectReader;env?:Record<string,string|undefined>};
function keyValid(key:string):boolean{return key.startsWith('weact-new/')&&key.length<=1024&&!/[\\\u0000-\u0020\u007f?#%]/.test(key)&&key.split('/').every(part=>part!==''&&part!=='.'&&part!=='..');}
async function bytesOf(body:S3ObjectResponse['body'],signal:AbortSignal):Promise<Uint8Array>{if(signal.aborted)throw unavailable();if(body instanceof Uint8Array){if(body.byteLength>MAX_BYTES)throw unavailable();return Uint8Array.from(body);}const chunks:Uint8Array[]=[];let size=0;for await(const chunk of body){if(signal.aborted||!(chunk instanceof Uint8Array))throw unavailable();size+=chunk.byteLength;if(size>MAX_BYTES)throw unavailable();chunks.push(chunk);}const result=new Uint8Array(size);let offset=0;for(const chunk of chunks){result.set(chunk,offset);offset+=chunk.byteLength;}return result;}
function defaultReader(config:ReturnType<typeof parseS3ObjectStoreConfig>):ObjectReader{const client=new S3Client({endpoint:config.endpoint,region:config.region,forcePathStyle:true,maxAttempts:2,credentials:{accessKeyId:config.accessKeyId,secretAccessKey:config.secretAccessKey}});return async input=>{const response=await client.send(new GetObjectCommand({Bucket:input.bucket,Key:input.key}),{abortSignal:input.signal});if(!response.Body)throw unavailable();return {body:response.Body.transformToWebStream() as unknown as AsyncIterable<Uint8Array>,contentType:response.ContentType,contentLength:response.ContentLength};};}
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
 private readonly repository:Partial<Pick<LegacyPublicPhotoRepository,'contentPhoto'|'legacyMedia'>>;
 private readonly config:ReturnType<typeof parseS3ObjectStoreConfig>;
 private readonly readObject:ObjectReader;
 constructor(_legacyOrigin?:string,deps:Dependencies={}){this.config=parseS3ObjectStoreConfig(deps.env??process.env);if(this.config.keyPrefix!=='weact-new/')throw unavailable();this.repository=deps.repository??new PostgresLegacyPublicReadRepository(deps.pool??cmsPostgresRuntime().pool);this.readObject=deps.readObject??defaultReader(this.config);}
 private async manifest(id:string,variant:PublicContentPhotoInput['variant']){try{return await this.repository.contentPhoto?.(id,variant)??null;}catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}}
 private async legacyManifest(identity:LegacyPublicMediaIdentity){try{return await this.repository.legacyMedia?.(identity)??null;}catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}}
 private async readManifest(before:LegacyPublicContentPhotoManifest|LegacyPublicMediaManifest,maxWidth:number,external:AbortSignal|undefined,reload:()=>Promise<LegacyPublicContentPhotoManifest|LegacyPublicMediaManifest|null>):Promise<PublicContentPhotoResult>{
  if(external?.aborted)throw unavailable();if(!keyValid(before.objectKey)||!/^[a-f0-9]{64}$/.test(before.sha256)||!Number.isSafeInteger(before.width)||before.width<1||before.width>maxWidth||!Number.isSafeInteger(before.height)||before.height<1||before.width*before.height>40000000||!Number.isSafeInteger(before.byteSize)||before.byteSize<12||before.byteSize>MAX_BYTES)throw unavailable();
  const signal=external?AbortSignal.any([external,AbortSignal.timeout(5000)]):AbortSignal.timeout(5000);
  try{const response=await this.readObject({bucket:this.config.buckets.derivatives,key:before.objectKey,signal});if(response.contentType?.split(';',1)[0]?.trim().toLowerCase()!=='image/webp'||response.contentLength!==undefined&&Number(response.contentLength)!==before.byteSize)throw unavailable();const bytes=await bytesOf(response.body,signal),buffer=Buffer.from(bytes);if(bytes.byteLength!==before.byteSize||createHash('sha256').update(bytes).digest('hex')!==before.sha256||!publicPhotoWebpStructure(buffer))throw unavailable();
   const decoder=sharp(buffer,{limitInputPixels:40000000,failOn:'error',animated:false});const metadata=await decoder.metadata();if(signal.aborted||metadata.format!=='webp'||metadata.width!==before.width||metadata.height!==before.height||(metadata.pages!==undefined&&metadata.pages!==1))throw unavailable();const decoded=await decoder.raw().toBuffer({resolveWithObject:true});if(signal.aborted||decoded.info.width!==before.width||decoded.info.height!==before.height)throw unavailable();
   const current=await reload();if(!current||JSON.stringify(current)!==JSON.stringify(before))throw conflict();return {bytes,mime:'image/webp',width:current.width,height:current.height,alt:current.alt,sha:current.sha256};
  }catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}
 }
 async read(value:PublicContentPhotoInput,external?:AbortSignal):Promise<PublicContentPhotoResult>{
  let input:PublicContentPhotoInput;try{input=Object.freeze(publicContentPhotoInput(value));}catch{throw new PublicContentSourceError('INVALID_REQUEST',400);}
  const before=await this.manifest(input.publicId,input.variant);if(!before)throw new PublicContentSourceError('NOT_FOUND',404);if(before.documentVersion!==input.documentVersion)throw conflict();
  return this.readManifest(before,input.variant==='card_320'?320:640,external,()=>this.manifest(input.publicId,input.variant));
 }
 async readLegacyMedia(value:LegacyPublicMediaIdentity,external?:AbortSignal):Promise<PublicContentPhotoResult>{
  const before=await this.legacyManifest(value);if(!before)throw new PublicContentSourceError('NOT_FOUND',404);
  const maxWidth=value.variant==='card_320'?320:value.variant==='card_640'?640:value.variant==='detail_960'?960:1600;
  return this.readManifest(before,maxWidth,external,()=>this.legacyManifest(value));
 }
}
