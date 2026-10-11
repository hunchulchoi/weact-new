import 'server-only';
import sharp from 'sharp';
import {createHash} from 'node:crypto';
import {GetObjectCommand,S3Client} from '@aws-sdk/client-s3';
import type {PublicAnimalPhotoInput,PublicAnimalPhotoResult} from '@/contracts/public-animal-photo';
import type {PublicAnimalGalleryMetadata} from '@/contracts/public-animal-gallery';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {PostgresLegacyPublicReadRepository,type LegacyPublicSqlPool} from '@/infrastructure/postgres-legacy-public-read-repository';
import {parseS3ObjectStoreConfig,type S3ObjectResponse} from '@/infrastructure/s3-object-store';
import {PublicContentSourceError} from './public-content-error';
import {publicPhotoWebpStructure} from './public-content-photo-source';

const MAX_BYTES=20*1024*1024,UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
type ObjectReader=(input:{bucket:string;key:string;signal:AbortSignal})=>Promise<S3ObjectResponse>;
type Dependencies={pool?:LegacyPublicSqlPool;readObject?:ObjectReader;env?:Record<string,string|undefined>};
const unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
function keyValid(key:string):boolean{return key.startsWith('weact-new/')&&key.length<=1024&&!/[\\\u0000-\u0020\u007f?#%]/.test(key)&&key.split('/').every(part=>part!==''&&part!=='.'&&part!=='..');}
async function bytesOf(body:S3ObjectResponse['body'],signal:AbortSignal):Promise<Uint8Array>{
 if(signal.aborted)throw unavailable();
 if(body instanceof Uint8Array){if(body.byteLength>MAX_BYTES)throw unavailable();return Uint8Array.from(body);}
 const chunks:Uint8Array[]=[];let size=0;
 for await(const chunk of body){if(signal.aborted||!(chunk instanceof Uint8Array))throw unavailable();size+=chunk.byteLength;if(size>MAX_BYTES)throw unavailable();chunks.push(chunk);}
 const out=new Uint8Array(size);let offset=0;for(const chunk of chunks){out.set(chunk,offset);offset+=chunk.byteLength;}return out;
}
function defaultReader(config:ReturnType<typeof parseS3ObjectStoreConfig>):ObjectReader{
 const client=new S3Client({endpoint:config.endpoint,region:config.region,forcePathStyle:true,maxAttempts:2,credentials:{accessKeyId:config.accessKeyId,secretAccessKey:config.secretAccessKey}});
 return async input=>{
  const value=await client.send(new GetObjectCommand({Bucket:input.bucket,Key:input.key}),{abortSignal:input.signal});
  if(!value.Body)throw unavailable();
  return {body:value.Body.transformToWebStream() as unknown as AsyncIterable<Uint8Array>,contentType:value.ContentType,contentLength:value.ContentLength};
 };
}

/** Reads only a currently public animal's rights-granted DB manifest, then fetches its exact scoped S3 object key. */
export class PublicAnimalPhotoSource {
 private readonly repository:PostgresLegacyPublicReadRepository;
 private readonly config:ReturnType<typeof parseS3ObjectStoreConfig>;
 private readonly readObject:ObjectReader;
 constructor(_legacyOrigin?:string,deps:Dependencies={}){
  this.config=parseS3ObjectStoreConfig(deps.env??process.env);
  if(this.config.keyPrefix!=='weact-new/')throw unavailable();
  this.repository=new PostgresLegacyPublicReadRepository(deps.pool??cmsPostgresRuntime().pool);
  this.readObject=deps.readObject??defaultReader(this.config);
 }
 async gallery(publicId:string,signal?:AbortSignal):Promise<PublicAnimalGalleryMetadata>{
  if(!UUID.test(publicId))throw new PublicContentSourceError('INVALID_REQUEST',400);
  if(signal?.aborted)throw unavailable();
  const gallery=await this.repository.animalGallery(publicId);
  if(!gallery)throw new PublicContentSourceError('NOT_FOUND',404);
  return gallery;
 }
 async read(value:PublicAnimalPhotoInput,external?:AbortSignal):Promise<PublicAnimalPhotoResult>{
  if(!value||!UUID.test(value.publicId)||!['card_320','card_640'].includes(value.variant)||value.position!==undefined&&(!Number.isSafeInteger(value.position)||value.position<0||value.position>39)||value.galleryVersion!==undefined&&(!Number.isSafeInteger(value.position)||!/^[a-f0-9]{64}$/.test(value.galleryVersion)))throw new PublicContentSourceError('INVALID_REQUEST',400);
  const before=await this.repository.animalPhoto(value.publicId,value.position??0,value.variant,value.galleryVersion);
  if(!before)throw new PublicContentSourceError('NOT_FOUND',404);
  if(!keyValid(before.objectKey)||!/^[a-f0-9]{64}$/.test(before.sha256)||!Number.isSafeInteger(before.width)||before.width<1||before.width>(value.variant==='card_320'?320:640)||!Number.isSafeInteger(before.height)||before.height<1||before.width*before.height>40000000)throw unavailable();
  const signal=external?AbortSignal.any([external,AbortSignal.timeout(5000)]):AbortSignal.timeout(5000);
  try{
   const response=await this.readObject({bucket:this.config.buckets.derivatives,key:before.objectKey,signal});
   if(response.contentType?.split(';',1)[0]?.trim().toLowerCase()!=='image/webp'||response.contentLength!==undefined&&Number(response.contentLength)>MAX_BYTES)throw unavailable();
   const bytes=await bytesOf(response.body,signal);
   if(response.contentLength!==undefined&&Number(response.contentLength)!==bytes.byteLength||!publicPhotoWebpStructure(Buffer.from(bytes))||createHash('sha256').update(bytes).digest('hex')!==before.sha256)throw unavailable();
   const image=sharp(Buffer.from(bytes),{limitInputPixels:40000000,failOn:'error',animated:false}),metadata=await image.metadata();
   if(metadata.format!=='webp'||metadata.width!==before.width||metadata.height!==before.height||metadata.pages!==undefined&&metadata.pages!==1)throw unavailable();
   const after=await this.repository.animalPhoto(value.publicId,value.position??0,value.variant);
   if(!after)throw new PublicContentSourceError('NOT_FOUND',404);
   if(after.objectKey!==before.objectKey||after.sha256!==before.sha256||after.width!==before.width||after.height!==before.height)throw new PublicContentSourceError('CONFLICT',409);
   return {bytes,mime:'image/webp',width:before.width,height:before.height,alt:before.alt,sha:before.sha256};
  }catch(error){if(error instanceof PublicContentSourceError)throw error;throw unavailable();}
 }
}
