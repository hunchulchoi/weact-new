import type {LinkThumbnailInput} from '@/contracts/link-thumbnail';
import type {CmsMediaUploadResult} from '@/contracts/media-upload';
import type {CmsMediaLibraryItem} from '@/contracts/media-library';
import type {CmsMediaIdentity} from '@/contracts/media';
import {normalizeLinkCard} from './link-card';
import {normalizeEditorMediaUrl} from './cms-editor-media-url';
import {isCmsPhotoPlainText} from './editor/cms-photo';
import {readLinkResponseJson} from './link-metadata-client';
import {EditorRequestError} from './editor/request-error';
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const RESOURCES=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
function record(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value || typeof value!=='object' || Array.isArray(value) || Object.keys(value).length!==keys.length || Object.keys(value).some(k=>!keys.includes(k)))throw new Error();
 return value as Record<string,unknown>;
}
const positive=(value:unknown):value is number=>typeof value==='number' && Number.isSafeInteger(value) && value>0;
function media(value:unknown,input:LinkThumbnailInput,attachment:number,variant:'card_320'|'detail_960'):CmsMediaIdentity {
 const r=record(value,['resource','id','attachment','uuid','version','sha','variant']);
 if(r.resource!==input.resource || r.id!==input.id || r.attachment!==attachment || r.variant!==variant || !positive(r.version) || typeof r.uuid!=='string' || typeof r.sha!=='string')throw new Error();
 const identity={resource:input.resource,id:input.id,attachment,uuid:r.uuid,version:r.version,sha:r.sha,variant};
 const raw='/api/cms/media?'+new URLSearchParams(Object.entries(identity).map(([k,v])=>[k,String(v)]));if(normalizeEditorMediaUrl(raw)!==raw)throw new Error();
 return identity;
}
function uploadValue(value:unknown,input:LinkThumbnailInput):CmsMediaUploadResult|null {
 const outer=record(value,['upload']);if(outer.upload===null)return null;
 const r=record(outer.upload,['resource','id','mutationId','expiresAt','pending','asset']);
 if(r.resource!==input.resource || r.id!==input.id || r.mutationId!==input.mutationId || r.pending!==true || !positive(r.expiresAt) || r.expiresAt<=Date.now() || r.expiresAt>Date.now()+30*60000)throw new Error();
 const a=record(r.asset,['id','alt','caption','width','height','thumbnail','image']);
 if(!positive(a.id) || !positive(a.width) || a.width>960 || !positive(a.height) || a.height>960 || !isCmsPhotoPlainText(a.alt,2000) || !isCmsPhotoPlainText(a.caption,4000))throw new Error();
 const image=media(a.image,input,a.id,'detail_960'),thumbnail=media(a.thumbnail,input,a.id,'card_320');if(image.uuid!==thumbnail.uuid || image.version!==thumbnail.version)throw new Error();
 const asset:CmsMediaLibraryItem={id:a.id,alt:a.alt,caption:a.caption,width:a.width,height:a.height,image,thumbnail};
 return {resource:input.resource,id:input.id,mutationId:input.mutationId,expiresAt:r.expiresAt,pending:true,asset};
}
async function wait<T>(operation:Promise<T>,signal:AbortSignal):Promise<T>{
 let rejectAbort!:(error:Error)=>void;const cancelled=new Promise<never>((_,reject)=>rejectAbort=reject);
 const abort=()=>rejectAbort(new Error());signal.addEventListener('abort',abort,{once:true});try{signal.throwIfAborted();return await Promise.race([operation,cancelled]);}finally{signal.removeEventListener('abort',abort);}
}
/** No arbitrary thumbnail URL, credential, original filename or storage key is a client field. */
export async function requestLinkThumbnail(input:LinkThumbnailInput,signal:AbortSignal):Promise<CmsMediaUploadResult|null>{
 try{
  const r=record(input,['resource','id','version','url','mutationId']),card=normalizeLinkCard(input.url,'링크');
  if(!RESOURCES.includes(input.resource) || !/^wp:[1-9][0-9]{0,14}$/.test(input.id) || !/^sha256:[a-f0-9]{64}$/.test(input.version) || !UUID.test(input.mutationId) || !card || card.url!==r.url)throw new Error();
 }catch{throw new EditorRequestError('INVALID_REQUEST');}
 const combined=AbortSignal.any([signal,AbortSignal.timeout(65000)]);
 try{
  combined.throwIfAborted();const response=await wait(fetch('/api/cms/link-thumbnail',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:combined,headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}),combined);
  const value=await readLinkResponseJson(response,combined,65536);combined.throwIfAborted();
  if(response.status!==200){const r=record(value,['error']),e=record(r.error,['code','message']);const codes:Record<number,string[]>={400:['INVALID_REQUEST'],401:['AUTH_REQUIRED'],403:['FORBIDDEN'],404:['NOT_FOUND'],409:['CONFLICT'],422:['UNSUPPORTED_CONTENT'],429:['RATE_LIMITED'],503:['SOURCE_UNAVAILABLE','WRITE_DISABLED']};throw new EditorRequestError(typeof e.code==='string' && codes[response.status]?.includes(e.code)?e.code:'SOURCE_UNAVAILABLE');}
  return uploadValue(value,input);
 }catch(error){if(error instanceof EditorRequestError)throw error;throw new EditorRequestError('SOURCE_UNAVAILABLE');}
}
