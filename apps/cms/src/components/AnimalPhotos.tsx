'use client';
import {useEffect,useId,useMemo,useRef,useState} from 'react';
import './animal-photo-captions.css';
import {AnimalPhotoListError,requestAnimalPhotoList} from '@/lib/animal-photo-list-client';
import {ANIMAL_PHOTO_PROCESSING,ANIMAL_PHOTO_RIGHTS} from '@/contracts/domain-animal-photos';
import type {AnimalPhotoVariant,DomainAnimalPhoto,DomainAnimalPhotoManifest,DomainAnimalPhotos} from '@/contracts/domain-animal-photos';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MAX_BYTES=20*1024*1024;
const processingLabels={pending:'처리 대기',processing:'처리 중',ready:'준비 완료',failed:'처리 실패',quarantined:'격리',deleted:'삭제'};
const rightsLabels={pending:'권리 확인 중',authorized:'사용 승인',self_created:'직접 촬영',rejected:'사용 불가'};
const failure='사진을 불러오지 못했습니다. 다시 시도해 주세요.';
function message(status:number){return status===401?'로그인이 필요합니다.':status===403?'개체 자료를 열람할 권한이 없습니다.':status===404?'사진을 찾을 수 없습니다.':status===409?'개체 자료가 변경되었습니다. 목록에서 개체 상세를 다시 열어 주세요.':failure;}
function exact(value:unknown,keys:string[]):value is Record<string,unknown>{return !!value && typeof value==='object' && !Array.isArray(value) && Object.keys(value).length===keys.length && keys.every(key=>Object.hasOwn(value,key));}
function positive(value:unknown,max=Number.MAX_SAFE_INTEGER):value is number{return Number.isSafeInteger(value) && (value as number)>0 && (value as number)<=max;}
function manifest(value:unknown,variant:AnimalPhotoVariant):value is DomainAnimalPhotoManifest{
 if(!exact(value,['sha','width','height','byteSize']) || typeof value.sha!=='string' || !/^[0-9a-f]{64}$/.test(value.sha) || !positive(value.byteSize,MAX_BYTES) || value.byteSize<12)return false;
 return variant==='card_320'?positive(value.width,320) && value.height===value.width:positive(value.width,960) && positive(value.height,16384) && value.width*value.height<=40000000;
}
function photosValue(value:unknown,id:string,version:number):DomainAnimalPhotos{
 if(!exact(value,['id','version','items']) || value.id!==id || value.version!==version || !Array.isArray(value.items) || value.items.length>40)throw new Error();
 const seen=new Set<string>();
 for(const photo of value.items){
  const hasCaption=!!photo&&typeof photo==='object'&&Object.hasOwn(photo,'caption');
  if(!exact(photo,['assetId','assetVersion','alt','processingStatus','rightsStatus','variants',...(hasCaption?['caption']:[])]) || typeof photo.assetId!=='string' || !UUID.test(photo.assetId) || seen.has(photo.assetId) || !positive(photo.assetVersion))throw new Error();
  if(hasCaption&&photo.caption!==null&&(typeof photo.caption!=='string'||!photo.caption.isWellFormed()||[...photo.caption].length>4000||new TextEncoder().encode(photo.caption).byteLength>16000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(photo.caption)))throw new Error();
  if(photo.alt!==null && (typeof photo.alt!=='string' || !photo.alt.isWellFormed() || [...photo.alt].length>500 || new TextEncoder().encode(photo.alt).byteLength>2000 || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(photo.alt)))throw new Error();
  if(typeof photo.processingStatus!=='string' || !(ANIMAL_PHOTO_PROCESSING as readonly string[]).includes(photo.processingStatus) || typeof photo.rightsStatus!=='string' || !(ANIMAL_PHOTO_RIGHTS as readonly string[]).includes(photo.rightsStatus))throw new Error();
  if(photo.processingStatus==='ready'?!exact(photo.variants,['card_320','detail_960']) || !manifest(photo.variants.card_320,'card_320') || !manifest(photo.variants.detail_960,'detail_960'):photo.variants!==null)throw new Error();
  seen.add(photo.assetId);
 }
 return value as DomainAnimalPhotos;
}
class PhotoReadError extends Error{constructor(readonly status:number){super(message(status));}}
function imagePath(id:string,version:number,photo:DomainAnimalPhoto,variant:AnimalPhotoVariant){return '/api/cms/animals/'+id+'/photos/'+photo.assetId+'?'+new URLSearchParams({version:String(version),assetVersion:String(photo.assetVersion),variant,sha:photo.variants![variant].sha});}
async function imageBytes(path:string,expected:DomainAnimalPhotoManifest,signal:AbortSignal):Promise<Uint8Array>{
 const controller=new AbortController();let reader:ReadableStreamDefaultReader<Uint8Array>|undefined,response:Response|undefined;
 let bodyCancelled=false;
 const cancelUnread=()=>{if(bodyCancelled || !response?.body || response.body.locked)return;bodyCancelled=true;try{void response.body.cancel().catch(()=>{});}catch{/* Untrusted cleanup must not delay the settled request. */}};
 const abort=()=>controller.abort();signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
 let rejectAbort!:(error:PhotoReadError)=>void;
 const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
 const onAbort=()=>rejectAbort(new PhotoReadError(503));controller.signal.addEventListener('abort',onAbort,{once:true});if(controller.signal.aborted)onAbort();
 const timer=setTimeout(abort,15000);
 const operation=(async()=>{
  response=await fetch(path,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
  if(controller.signal.aborted){cancelUnread();throw new PhotoReadError(503);}
  if(response.status!==200)throw new PhotoReadError(response.status);
  if(response.redirected || !/^image\/webp(?:\s*;|$)/i.test(response.headers.get('content-type')??''))throw new PhotoReadError(503);
  const length=response.headers.get('content-length');if(length!==null && (!/^(?:0|[1-9][0-9]*)$/.test(length) || Number(length)!==expected.byteSize || Number(length)>MAX_BYTES))throw new PhotoReadError(503);
  reader=response.body?.getReader();if(!reader)throw new PhotoReadError(503);
  const chunks:Uint8Array[]=[];let size=0;
  while(true){const next=await reader.read();if(controller.signal.aborted)throw new PhotoReadError(503);if(next.done)break;size+=next.value.byteLength;if(size>MAX_BYTES || size>expected.byteSize)throw new PhotoReadError(503);chunks.push(next.value);}
  if(size!==expected.byteSize || size<12)throw new PhotoReadError(503);
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  if(bytes[0]!==82 || bytes[1]!==73 || bytes[2]!==70 || bytes[3]!==70 || bytes[8]!==87 || bytes[9]!==69 || bytes[10]!==66 || bytes[11]!==80 || new DataView(bytes.buffer).getUint32(4,true)+8!==size)throw new PhotoReadError(503);
  return bytes;
 })();
 try{return await Promise.race([operation,aborted]);}finally{clearTimeout(timer);signal.removeEventListener('abort',abort);controller.signal.removeEventListener('abort',onAbort);controller.abort();if(reader){void reader.cancel().catch(()=>{});try{reader.releaseLock();}catch{/* Cancellation settles any pending read. */}}else cancelUnread();}
}
type PreviewPool={run:(task:()=>Promise<Uint8Array>,signal:AbortSignal)=>Promise<Uint8Array>};
function previewPool():PreviewPool{
 let active=0;const waiting:Array<()=>void>=[];
 const pump=()=>{while(active<2 && waiting.length){active++;waiting.shift()!();}};
 return {run(task,signal){return new Promise((resolve,reject)=>{
  const abort=()=>reject(new PhotoReadError(503));signal.addEventListener('abort',abort,{once:true});
  waiting.push(()=>{if(signal.aborted){signal.removeEventListener('abort',abort);reject(new PhotoReadError(503));active--;pump();return;}void task().then(resolve,reject).finally(()=>{signal.removeEventListener('abort',abort);active--;pump();});});pump();
 });}};
}
function usePrivateImage(path:string,expected:DomainAnimalPhotoManifest,pool:PreviewPool|null,onTerminalError:(status:401|403|409)=>void){
 const [retry,setRetry]=useState(0),[state,setState]=useState<{url:string|null;loading:boolean;error:string|null}>({url:null,loading:true,error:null});
 const callback=useRef(onTerminalError),imageFailure=useRef<()=>void>(()=>{});callback.current=onTerminalError;
 useEffect(()=>{
  const controller=new AbortController();let url:string|null=null;
  const release=()=>{if(url!==null){URL.revokeObjectURL(url);url=null;}};
  setState({url:null,loading:true,error:null});
  imageFailure.current=()=>{if(!controller.signal.aborted){release();setState({url:null,loading:false,error:failure});}};
  const run=()=>imageBytes(path,expected,controller.signal);
  void (pool?pool.run(run,controller.signal):run()).then(bytes=>{
   if(controller.signal.aborted)return;
   url=URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>],{type:'image/webp'}));
   if(controller.signal.aborted){release();return;}setState({url,loading:false,error:null});
  }).catch(error=>{if(controller.signal.aborted)return;release();const status=error instanceof PhotoReadError?error.status:503;setState({url:null,loading:false,error:message(status)});if(status===401 || status===403 || status===409)callback.current(status);});
  return()=>{controller.abort();release();};
 },[path,expected,pool,retry]);
 return {...state,retry:()=>setRetry(value=>value+1),onImageError:()=>imageFailure.current()};
}
function ReadyPhoto({id,version,photo,index,pool,onOpen,onTerminalError}:{id:string;version:number;photo:DomainAnimalPhoto;index:number;pool:PreviewPool;onOpen:(trigger:HTMLElement)=>void;onTerminalError:(status:401|403|409)=>void}){
 const image=usePrivateImage(imagePath(id,version,photo,'card_320'),photo.variants!.card_320,pool,onTerminalError);
 return <>{image.loading && <p role="status" aria-label={'사진 '+(index+1)+' 상태'}>사진을 불러오는 중…</p>}{image.error && <><p role="alert">{image.error}</p><button type="button" className="button" onClick={image.retry}>사진 {index+1} 다시 불러오기</button></>}{image.url && <button type="button" className="animal-workspace__photo-open" aria-label={'사진 '+(index+1)+' 크게 보기'} onClick={event=>onOpen(event.currentTarget)}><img src={image.url} alt={photo.alt??'개체 사진 '+(index+1)} width={photo.variants!.card_320.width} height={photo.variants!.card_320.height} onError={image.onImageError}/><span>크게 보기</span></button>}</>;
}
function PhotoCaption({caption,index}:{caption?:string|null;index:number}){
 return typeof caption==='string'&&caption!==''?<div role="group" aria-label={'사진 '+(index+1)+' 설명'} className="animal-photo-caption"><p>{caption}</p></div>:null;
}
function PhotoModal({id,version,photo,index,total,trigger,onClose,onTerminalError}:{id:string;version:number;photo:DomainAnimalPhoto;index:number;total:number;trigger:HTMLElement;onClose:()=>void;onTerminalError:(status:401|403|409)=>void}){
 const dialog=useRef<HTMLDialogElement|null>(null),closeButton=useRef<HTMLButtonElement|null>(null),titleId=useId();
 const image=usePrivateImage(imagePath(id,version,photo,'detail_960'),photo.variants!.detail_960,null,onTerminalError);
 useEffect(()=>{const node=dialog.current;if(node){if(typeof node.showModal==='function')node.showModal();else node.setAttribute('open','');}closeButton.current?.focus();return()=>{if(node?.open && typeof node.close==='function')node.close();if(trigger.isConnected)trigger.focus();};},[trigger]);
 return <dialog ref={dialog} className="animal-workspace__photo-dialog" aria-modal="true" aria-labelledby={titleId} onCancel={event=>{event.preventDefault();onClose();}} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();onClose();}}}><div className="animal-workspace__photo-dialog-heading"><h3 id={titleId}>사진 크게 보기</h3><button ref={closeButton} type="button" className="button" onClick={onClose}>사진 닫기</button></div><p>사진 {index+1} / {total}</p>{image.loading && <p role="status">사진을 불러오는 중…</p>}{image.error && <><p role="alert">{image.error}</p><button type="button" className="button" onClick={image.retry}>크게 보기 다시 불러오기</button></>}{image.url && <img className="animal-workspace__photo-large" src={image.url} alt={photo.alt??'개체 사진 '+(index+1)} width={photo.variants!.detail_960.width} height={photo.variants!.detail_960.height} onError={image.onImageError}/>}<PhotoCaption caption={photo.caption} index={index}/></dialog>;
}
type GalleryState={owner:string;generation:number;loading:boolean;photos:DomainAnimalPhotos|null;error:string|null;status:number|null};
export function AnimalPhotos({id,version,onAuthorityDenied}:{id:string;version:number;onAuthorityDenied?:(status:401|403)=>void}){
 const owner=id+':'+version;
 const [state,setState]=useState<GalleryState>({owner,generation:0,loading:false,photos:null,error:null,status:null}),[modal,setModal]=useState<{assetId:string;index:number;trigger:HTMLElement}|null>(null);
 const currentOwner=useRef(owner),generation=useRef(0),controller=useRef<AbortController|null>(null),pending=useRef(false),deniedCallback=useRef(onAuthorityDenied);currentOwner.current=owner;deniedCallback.current=onAuthorityDenied;
 useEffect(()=>{controller.current?.abort();generation.current++;pending.current=false;setModal(null);setState({owner,generation:generation.current,loading:false,photos:null,error:null,status:null});return()=>{controller.current?.abort();generation.current++;pending.current=false;};},[owner]);
 const visible=state.owner===owner?state:{owner,generation:0,loading:false,photos:null,error:null,status:null};
 const pool=useMemo(previewPool,[visible.photos]);
 async function load(){
  if(!UUID.test(id) || !positive(version) || pending.current)return;
  const requestOwner=owner,requestGeneration=++generation.current,requestController=new AbortController();controller.current?.abort();controller.current=requestController;pending.current=true;setModal(null);setState({owner,generation:requestGeneration,loading:true,photos:null,error:null,status:null});
  const active=()=>!requestController.signal.aborted && currentOwner.current===requestOwner && generation.current===requestGeneration;
  try{const photos=photosValue(await requestAnimalPhotoList(id,version,requestController.signal),id,version);if(active())setState({owner,generation:requestGeneration,loading:false,photos,error:null,status:null});}
  catch(error){if(active()){const safe=error instanceof AnimalPhotoListError?error.status:503;setState({owner,generation:requestGeneration,loading:false,photos:null,error:message(safe),status:safe});if(safe===401 || safe===403)deniedCallback.current?.(safe);}}
  finally{if(active())pending.current=false;}
 }
 function terminal(status:401|403|409,sourceGeneration:number){if(currentOwner.current!==owner || generation.current!==sourceGeneration)return;controller.current?.abort();generation.current++;pending.current=false;setModal(null);setState({owner,generation:generation.current,loading:false,photos:null,error:message(status),status});if(status===401 || status===403)deniedCallback.current?.(status);}
 const modalPhoto=modal?visible.photos?.items.find(photo=>photo.assetId===modal.assetId && photo.variants!==null):null;
 const canReload=visible.status!==401 && visible.status!==403 && visible.status!==409;
 return <section className="animal-workspace__photos" aria-label="개체 사진"><h3>사진</h3><p className="animal-workspace__help">등록된 사진과 처리 상태를 읽기 전용으로 확인합니다.</p>{canReload && <button type="button" className="button" disabled={visible.loading || !UUID.test(id) || !positive(version)} onClick={()=>void load()}>{visible.photos || visible.error?'사진 다시 불러오기':'사진 불러오기'}</button>}{visible.loading && <p role="status" aria-label="개체 사진 상태">사진 목록을 불러오는 중…</p>}{visible.error && <p role="alert">{visible.error}</p>}
  {visible.photos && (visible.photos.items.length===0?<p role="status">등록된 사진이 없습니다.</p>:<ol className="animal-workspace__photo-grid">{visible.photos.items.map((photo,index)=><li key={photo.assetId} data-photo-id={photo.assetId}>{photo.variants?<ReadyPhoto id={id} version={version} photo={photo} index={index} pool={pool} onOpen={trigger=>setModal({assetId:photo.assetId,index,trigger})} onTerminalError={status=>terminal(status,visible.generation)}/>:<div className="animal-workspace__photo-placeholder"><span>사진 {index+1}</span><strong>{processingLabels[photo.processingStatus]}</strong></div>}<p className="animal-workspace__photo-state">{photo.processingStatus==='ready' && <span>{processingLabels[photo.processingStatus]} · </span>}{rightsLabels[photo.rightsStatus]}</p>{photo.alt!==null && <p className="animal-workspace__photo-alt">{photo.alt}</p>}<PhotoCaption caption={photo.caption} index={index}/></li>)}</ol>)}
  {modal && modalPhoto && <PhotoModal key={modal.assetId} id={id} version={version} photo={modalPhoto} index={modal.index} total={visible.photos!.items.length} trigger={modal.trigger} onClose={()=>setModal(null)} onTerminalError={status=>terminal(status,visible.generation)}/>}
 </section>;
}

// Share the existing private-byte contract with the current-page grid previews.
export {imageBytes as readAnimalPhotoBytes,PhotoReadError as AnimalPhotoReadError};
