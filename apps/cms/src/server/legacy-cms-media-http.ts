import 'server-only';
import {createHash} from 'node:crypto';
import type {LegacyPublicMediaIdentity,LegacyPublicMediaVariant} from '@/infrastructure/postgres-legacy-public-read-repository';
import {PublicContentPhotoSource} from './public-content-photo-source';
import {PublicContentSourceError} from './public-content-error';
import {loadNativeCmsConfig} from './native-cms-config';

const HEADERS={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'};
const MAX_BYTES=20*1024*1024;
const PATH=/^\/wp-json\/weact\/v1\/cms-media\/(0|[1-9][0-9]{0,15})\/([1-9][0-9]{0,15})\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/v([1-9][0-9]{0,8})\/([a-f0-9]{64})\/(card_320|card_640|detail_960|detail_1600)\.webp$/;
type Source=Pick<PublicContentPhotoSource,'readLegacyMedia'>;
type Dependencies={config?:()=>{publicOrigin:string};sourceFactory?:(origin:string)=>Source};
const unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);

function invalid():PublicContentSourceError{return new PublicContentSourceError('INVALID_REQUEST',400);}
function identity(request:Request,origin:string):LegacyPublicMediaIdentity{
 let url:URL;try{url=new URL(request.url);}catch{throw invalid();}
 if(url.origin!==origin||url.search||url.hash||!request.url.startsWith(origin+'/'))throw invalid();
 const match=PATH.exec(url.pathname);if(!match)throw invalid();
 const [,rawOwner,rawAttachment,uuid,rawVersion,sha,rawVariant]=match;
 const owner=Number(rawOwner),attachment=Number(rawAttachment),version=Number(rawVersion);
 if(!Number.isSafeInteger(owner)||!Number.isSafeInteger(attachment)||!Number.isSafeInteger(version))throw invalid();
 return {owner,attachment,uuid:uuid!,version,sha:sha!,variant:rawVariant as LegacyPublicMediaVariant};
}
function safeError(error:unknown):PublicContentSourceError{
 if(error instanceof PublicContentSourceError&&(error.status===404||error.status===409||error.status===400))return error;
 return unavailable();
}
function verified(value:unknown,identity:LegacyPublicMediaIdentity){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)return null;
 const row=value as Record<string,unknown>,keys=['bytes','mime','width','height','alt','sha'];
 if(Reflect.ownKeys(row).length!==keys.length||keys.some(key=>!Object.hasOwn(row,key))||!(row.bytes instanceof Uint8Array)||row.bytes.byteLength<12||row.bytes.byteLength>MAX_BYTES||row.mime!=='image/webp'||!Number.isSafeInteger(row.width)||typeof row.width!=='number'||row.width<1||row.width>(identity.variant==='card_320'?320:identity.variant==='card_640'?640:identity.variant==='detail_960'?960:1600)||!Number.isSafeInteger(row.height)||typeof row.height!=='number'||row.height<1||row.height>40000||row.width*row.height>40000000||typeof row.alt!=='string'||!row.alt.isWellFormed()||Buffer.byteLength(row.alt)>2000||typeof row.sha!=='string'||row.sha!==identity.sha||! /^[a-f0-9]{64}$/.test(row.sha))return null;
 const bytes=new Uint8Array(row.bytes),buffer=Buffer.from(bytes);
 if(createHash('sha256').update(bytes).digest('hex')!==row.sha||buffer.toString('ascii',0,4)!=='RIFF'||buffer.toString('ascii',8,12)!=='WEBP'||buffer.readUInt32LE(4)+8!==bytes.byteLength)return null;
 return {bytes,width:row.width,height:row.height};
}

/** Retains the existing public media URL while serving only a current, rights-approved MinIO manifest. */
export function createLegacyCmsMediaHandler(deps:Dependencies={}){
 return async(request:Request):Promise<Response>=>{
  if(request.method!=='GET')return Response.json({error:{code:'INVALID_REQUEST',message:'GET 요청이 필요합니다.'}},{status:405,headers:{...HEADERS,Allow:'GET'}});
  let source:Source|undefined;
  try{
   const config=(deps.config??loadNativeCmsConfig)(),input=identity(request,config.publicOrigin);
   source=(deps.sourceFactory??(origin=>new PublicContentPhotoSource(origin)))(config.publicOrigin);
   const controller=new AbortController(),signal=AbortSignal.any([request.signal,controller.signal]);let timer:ReturnType<typeof setTimeout>|undefined;
   try{
    const timeout=new Promise<never>((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(unavailable());},5000);});
    const result=await Promise.race([source.readLegacyMedia(input,signal),timeout]);
    const image=verified(result,input);if(!image)throw unavailable();
    return new Response(image.bytes.buffer as ArrayBuffer,{headers:{...HEADERS,'Content-Type':'image/webp','Content-Length':String(image.bytes.byteLength),'X-Weact-Image-Width':String(image.width),'X-Weact-Image-Height':String(image.height)}});
   }finally{clearTimeout(timer);controller.abort();}
  }catch(error){const result=safeError(error);return Response.json({error:{code:result.code,message:result.message}},{status:result.status,headers:HEADERS});}
 };
}
export const legacyCmsMediaRequest=createLegacyCmsMediaHandler();
export function legacyCmsMediaMethodNotAllowed():Response{return Response.json({error:{code:'INVALID_REQUEST',message:'GET 요청이 필요합니다.'}},{status:405,headers:{...HEADERS,Allow:'GET'}});}
