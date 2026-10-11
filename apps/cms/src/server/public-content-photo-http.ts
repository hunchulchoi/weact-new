import 'server-only';
import {createHash} from 'node:crypto';
import sharp,{type Sharp} from 'sharp';
import {loadNativeCmsConfig} from './native-cms-config';
import {PublicContentPhotoSource} from './public-content-photo-source';
import {PublicContentSourceError} from './public-content-error';
import {PUBLIC_CONTENT_PHOTO_MAX_BYTES,type PublicContentPhotoInput,type PublicContentPhotoResult} from '@/contracts/public-content-photo';
const HEADERS={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow, noarchive'};
const invalid=()=>new PublicContentSourceError('INVALID_REQUEST',400),unavailable=()=>new PublicContentSourceError('SOURCE_UNAVAILABLE',503);
type Dependencies={config?:()=>{publicOrigin:string};sourceFactory?:(origin:string)=>Pick<PublicContentPhotoSource,'read'>};
type Owner=string|Promise<{id:string}>;
function identity(request:Request,id:string):PublicContentPhotoInput{
 const url=new URL(request.url);
 if(typeof id!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)||url.pathname!=='/public/photos/'+id||url.hash||url.search.length>256)throw invalid();
 const fields=[...url.searchParams.keys()],documentVersion=url.searchParams.get('documentVersion'),variant=url.searchParams.get('variant');
 if(fields.length!==2||url.searchParams.getAll('documentVersion').length!==1||url.searchParams.getAll('variant').length!==1||documentVersion===null||!/^sha256:[a-f0-9]{64}$/.test(documentVersion)||(variant!=='card_320'&&variant!=='card_640'))throw invalid();
 const canonical=new Set(new URLSearchParams({documentVersion,variant}).toString().split('&'));
 if(url.search.slice(1).split('&').some(pair=>!canonical.has(pair)))throw invalid();
 return {publicId:id,documentVersion,variant};
}
function safeError(error:unknown):PublicContentSourceError{
 if(error instanceof PublicContentSourceError){
  if(error.code==='INVALID_REQUEST'&&error.status===400)return invalid();
  if(error.code==='NOT_FOUND'&&error.status===404)return new PublicContentSourceError('NOT_FOUND',404);
  if(error.code==='CONFLICT'&&error.status===409)return new PublicContentSourceError('CONFLICT',409);
 }
 return unavailable();
}
async function verified(value:PublicContentPhotoResult,variant:PublicContentPhotoInput['variant'],signal:AbortSignal,onDecoder:(decoder:Sharp)=>void):Promise<{bytes:Uint8Array;width:number;height:number}>{
 const keys=['bytes','mime','width','height','alt','sha'];
 if(!value||typeof value!=='object'||Reflect.ownKeys(value).length!==keys.length||!keys.every(key=>Object.hasOwn(value,key))||!(value.bytes instanceof Uint8Array)||value.bytes.byteLength<12||value.bytes.byteLength>PUBLIC_CONTENT_PHOTO_MAX_BYTES||value.mime!=='image/webp'||!Number.isSafeInteger(value.width)||value.width<1||value.width>(variant==='card_320'?320:640)||!Number.isSafeInteger(value.height)||value.height<1||value.height>16384||value.width*value.height>40000000||typeof value.alt!=='string'||!value.alt.isWellFormed()||[...value.alt].length>500||new TextEncoder().encode(value.alt).byteLength>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value.alt)||typeof value.sha!=='string'||!/^[a-f0-9]{64}$/.test(value.sha))throw unavailable();
 const bytes=new Uint8Array(value.bytes),buffer=Buffer.from(bytes);
 const width=value.width,height=value.height;
 if(createHash('sha256').update(bytes).digest('hex')!==value.sha||buffer.toString('ascii',0,4)!=='RIFF'||buffer.toString('ascii',8,12)!=='WEBP'||buffer.readUInt32LE(4)+8!==bytes.byteLength)throw unavailable();
 if(signal.aborted)throw unavailable();
 // The source already fully decodes and verifies the manifest. Independently bind emitted size headers to these bytes.
 const decoder=sharp(buffer,{failOn:'warning',limitInputPixels:40000000});onDecoder(decoder);
 const metadata=await decoder.metadata();if(signal.aborted||metadata.format!=='webp'||metadata.width!==width||metadata.height!==height||(metadata.pages??1)!==1)throw unavailable();
 return {bytes,width,height};
}
export function publicContentPhotoMethodNotAllowed(head=false):Response{
 const headers={...HEADERS,Allow:'GET'};
 return head?new Response(null,{status:405,headers}):Response.json({error:{code:'INVALID_REQUEST',message:'GET 요청이 필요합니다.'}},{status:405,headers});
}
export function createPublicContentPhotoHandler(deps:Dependencies={}){
 return async(request:Request,owner:Owner):Promise<Response>=>{
  if(request.method!=='GET')return publicContentPhotoMethodNotAllowed(request.method==='HEAD');
  const controller=new AbortController(),signal=AbortSignal.any([request.signal,controller.signal]);let timer:ReturnType<typeof setTimeout>|undefined,abort:(()=>void)|undefined,decoder:Sharp|undefined;
  try{
   if(signal.aborted)throw unavailable();
   const canceled=new Promise<never>((_,reject)=>{abort=()=>reject(unavailable());signal.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>controller.abort(),5000);});
   const operation=(async()=>{
    const id=typeof owner==='string'?owner:(await owner).id;if(signal.aborted)throw unavailable();
    const input=identity(request,id),config=(deps.config??loadNativeCmsConfig)(),source=(deps.sourceFactory??(origin=>new PublicContentPhotoSource(origin)))(config.publicOrigin);
    if(signal.aborted)throw unavailable();const result=await source.read(input,signal);if(signal.aborted)throw unavailable();
    const image=await verified(result,input.variant,signal,value=>{decoder=value;});if(signal.aborted)throw unavailable();
    return new Response(image.bytes.buffer as ArrayBuffer,{headers:{...HEADERS,'Content-Type':'image/webp','Content-Length':String(image.bytes.byteLength),'X-Weact-Image-Width':String(image.width),'X-Weact-Image-Height':String(image.height)}});
   })();
   return await Promise.race([operation,canceled]);
  }catch(error){const safe=safeError(error);return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:HEADERS});}
  finally{clearTimeout(timer);if(abort)signal.removeEventListener('abort',abort);controller.abort();try{decoder?.destroy();}catch{/* Cleanup cannot emit details or replace the bounded result. */}}
 };
}
export const publicContentPhotoRequest=createPublicContentPhotoHandler();
