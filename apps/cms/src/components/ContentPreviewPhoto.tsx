'use client';

import {useLayoutEffect,useRef,useState} from 'react';
import {CMS_PREVIEW_MEDIA_MAX_BYTES,type CmsPreviewMediaInput,type CmsPreviewMediaResult} from '@/contracts/cms-preview-media';
import './content-preview-photo.css';

export type ContentPreviewPhotoProps={
 identity:CmsPreviewMediaInput|null;
 /** A caller-owned authority generation, never a cookie or nonce. */
 scopeToken:unknown;
 alt:string;
 onRead:(identity:CmsPreviewMediaInput,signal:AbortSignal)=>Promise<CmsPreviewMediaResult>;
 onAuthorityDenied?:(status:401|403)=>void;
};
const MAX_BYTES=CMS_PREVIEW_MEDIA_MAX_BYTES;
const RESOURCES=['stories.intro','about','volunteer','donate','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
const KEYS=['resource','id','documentVersion','attachment','uuid','assetVersion','sha'];
const positive=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>0;
function inputValue(value:unknown):CmsPreviewMediaInput|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const v=value as Record<string,unknown>,keys=Reflect.ownKeys(v);
 if(keys.length!==KEYS.length||keys.some(k=>typeof k!=='string'||!KEYS.includes(k))||typeof v.resource!=='string'||!RESOURCES.includes(v.resource)
  ||typeof v.id!=='string'||!/^wp:[1-9][0-9]*$/.test(v.id)||!positive(Number(v.id.slice(3)))
  ||typeof v.documentVersion!=='string'||!/^sha256:[0-9a-f]{64}$/.test(v.documentVersion)
  ||!positive(v.attachment)||!positive(v.assetVersion)||typeof v.uuid!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v.uuid)
  ||typeof v.sha!=='string'||!/^[0-9a-f]{64}$/.test(v.sha))return null;
 return {resource:v.resource,id:v.id,documentVersion:v.documentVersion,attachment:v.attachment,uuid:v.uuid,assetVersion:v.assetVersion,sha:v.sha};
}
/** Static, single-frame WebP only; decoder still verifies compressed payload below. */
function webpFrame(bytes:Uint8Array):{width:number;height:number}|null{
 if(bytes.length<20)return null;
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 const text=(at:number)=>String.fromCharCode(...bytes.subarray(at,at+4));
 const u24=(at:number)=>bytes[at]!|(bytes[at+1]!<<8)|(bytes[at+2]!<<16);
 if(text(0)!=='RIFF'||text(8)!=='WEBP'||view.getUint32(4,true)+8!==bytes.length)return null;
 let at=12,images=0,flags:number|undefined,cw=0,ch=0,width=0,height=0,frame='';const seen=new Set<string>();
 while(at<bytes.length){
  if(at+8>bytes.length)return null;
  const type=text(at),size=view.getUint32(at+4,true),p=at+8,end=p+size+(size%2);
  if(end>bytes.length||seen.has(type)||!['VP8 ','VP8L','VP8X','ALPH','ICCP','EXIF','XMP '].includes(type))return null;
  seen.add(type);
  if(type==='VP8X'){
   if(at!==12||size!==10||(bytes[p]!&0xc3)!==0||bytes[p+1]!==0||bytes[p+2]!==0||bytes[p+3]!==0)return null;
   flags=bytes[p]!;cw=u24(p+4)+1;ch=u24(p+7)+1;
  }else if(type==='VP8 '||type==='VP8L'){
   if(++images!==1)return null;frame=type;
   if(type==='VP8 '){
    if(size<10||(bytes[p]!&1)!==0||bytes[p+3]!==0x9d||bytes[p+4]!==1||bytes[p+5]!==0x2a)return null;
    width=view.getUint16(p+6,true)&0x3fff;height=view.getUint16(p+8,true)&0x3fff;
   }else{
    if(size<5||bytes[p]!==0x2f)return null;const bits=view.getUint32(p+1,true);if(bits>>>29)return null;
    width=(bits&0x3fff)+1;height=((bits>>>14)&0x3fff)+1;
   }
  }else{
   if(flags===undefined||size===0)return null;
   if(type==='ALPH'){
    const header=bytes[p]!;
    if(!(flags&0x10)||images||size<2||(header&0xc0)!==0||(header&3)>1||((header>>>4)&3)>1)return null;
    if((header&3)===0&&size!==1+cw*ch)return null;
   }else if(type==='ICCP'){if(!(flags&0x20)||images)return null;}
   else if(type==='EXIF'){if(!(flags&8)||images!==1)return null;}
   else if(type==='XMP '){if(!(flags&4)||images!==1)return null;}
  }
  if(size%2&&bytes[end-1]!==0)return null;at=end;
 }
 if(at!==bytes.length||images!==1||!width||!height||frame==='VP8L'&&seen.has('ALPH'))return null;
 if(flags!==undefined&&(cw!==width||ch!==height||!!(flags&0x20)!==seen.has('ICCP')||!!(flags&8)!==seen.has('EXIF')||!!(flags&4)!==seen.has('XMP ')
  ||frame==='VP8 '&&!!(flags&0x10)!==seen.has('ALPH')))return null;
 return {width,height};
}
function copiedResult(value:unknown):CmsPreviewMediaResult{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();
 const v=value as Record<string,unknown>,keys=Reflect.ownKeys(v);
 if(keys.length!==4||keys.some(k=>!['bytes','mime','width','height'].includes(String(k)))||v.mime!=='image/webp'
  ||!positive(v.width)||v.width>960||!positive(v.height)||v.height>16384||v.width*v.height>40000000
  ||!ArrayBuffer.isView(v.bytes)||Object.prototype.toString.call(v.bytes)!=='[object Uint8Array]')throw new Error();
 const input=v.bytes as Uint8Array;
 if(input.byteLength<12||input.byteLength>MAX_BYTES)throw new Error();
 const bytes=new Uint8Array(input),frame=webpFrame(bytes);
 if(!frame||frame.width!==v.width||frame.height!==v.height)throw new Error();
 return {bytes,mime:'image/webp',width:v.width,height:v.height};
}
function statusOf(error:unknown):number{
 if(!error||typeof error!=='object')return 503;
 const e=error as {code?:unknown;status?:unknown};
 if(e.code==='AUTH_REQUIRED'||e.status===401)return 401;
 if(e.code==='FORBIDDEN'||e.status===403)return 403;
 if(e.code==='CONFLICT'||e.status===409)return 409;
 return 503;
}
function message(status:number):string{
 if(status===401)return '로그인이 만료되어 사진을 표시할 수 없습니다.';
 if(status===403)return '사진을 볼 권한이 없습니다.';
 if(status===409)return '글이나 사진이 변경되었습니다. 미리보기를 다시 열어 주세요.';
 return '사진을 불러오지 못했습니다. 미리보기를 다시 열어 주세요.';
}
type PhotoState={key:string;scope:unknown;image?:{url:string;width:number;height:number;fail:()=>void};error?:number};

/** No source URL prop: an authorized callback supplies verified canonical attachment bytes. */
export function ContentPreviewPhoto({identity,scopeToken,alt,onRead,onAuthorityDenied}:ContentPreviewPhotoProps){
 const input=inputValue(identity),key=input?JSON.stringify(input):'none';
 const [state,setState]=useState<PhotoState>({key,scope:scopeToken});
 const callbacks=useRef({onRead,onAuthorityDenied});callbacks.current={onRead,onAuthorityDenied};
 const epoch=useRef(0);
 useLayoutEffect(()=>{
  const generation=++epoch.current,controller=new AbortController();let url:string|undefined,image:HTMLImageElement|undefined;
  const current=()=>epoch.current===generation&&!controller.signal.aborted;
  const clearImage=()=>{try{image?.removeAttribute('src');}catch{/* Cleanup cannot block authority withdrawal. */}if(url){try{URL.revokeObjectURL(url);}catch{/* Best effort browser cleanup. */}url=undefined;}};
  setState({key,scope:scopeToken});
  if(!input)return ()=>{epoch.current++;controller.abort();};
  let timer:ReturnType<typeof setTimeout>|undefined,abort:()=>void=()=>{};
  const canceled=new Promise<never>((_resolve,reject)=>{abort=()=>reject(new Error());controller.signal.addEventListener('abort',abort,{once:true});});
  timer=setTimeout(()=>controller.abort(),15000);
  const operation=(async()=>{
   const raw=await callbacks.current.onRead(input,controller.signal);if(!current())throw new Error();
   const result=copiedResult(raw);
   const digest=await crypto.subtle.digest('SHA-256',result.bytes.buffer as ArrayBuffer);if(!current())throw new Error();
   const sha=[...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');if(sha!==input.sha)throw new Error();
   url=URL.createObjectURL(new Blob([result.bytes.buffer as ArrayBuffer],{type:'image/webp'}));
   image=new Image();image.src=url;
   await image.decode();if(!current())throw new Error();
   if(image.naturalWidth!==result.width||image.naturalHeight!==result.height)throw new Error();
   return {url,width:result.width,height:result.height,fail:()=>{if(epoch.current!==generation)return;epoch.current++;controller.abort();clearImage();setState({key,scope:scopeToken,error:503});}};
  })();
  void Promise.race([operation,canceled]).then(photo=>{
   if(current())setState({key,scope:scopeToken,image:photo});else clearImage();
  },error=>{
   clearImage();if(epoch.current!==generation)return;
   const status=statusOf(error);setState({key,scope:scopeToken,error:status});
   if(status===401||status===403){try{callbacks.current.onAuthorityDenied?.(status);}catch{/* The parent still receives a fail-closed, cleared local view. */}}
  }).finally(()=>{clearTimeout(timer);controller.signal.removeEventListener('abort',abort);});
  return ()=>{epoch.current++;clearTimeout(timer);controller.abort();clearImage();};
 // key represents all immutable identity fields; callback changes do not restart a read.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,scopeToken]);
 const active=state.key===key&&state.scope===scopeToken?state:undefined;
 const safeAlt=typeof alt==='string'&&alt.isWellFormed()&&alt.length<=2000?alt:'';
 return <div className="cms-content-preview-photo">
  {!input?<p>사진을 표시할 수 없습니다.</p>:active?.image?<img src={active.image.url} alt={safeAlt} width={active.image.width} height={active.image.height} onError={active.image.fail}/>:active?.error?<p role="alert">{message(active.error)}</p>:<p role="status"><span className="cms-content-preview-photo__spinner" aria-hidden="true"/>사진을 불러오는 중…</p>}
 </div>;
}
