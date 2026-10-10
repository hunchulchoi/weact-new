'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import type {KeyboardEvent as ReactKeyboardEvent} from 'react';
import type {PublicAnimalGalleryMetadata} from '@/contracts/public-animal-gallery';
import {PublicAnimalPhoto} from './PublicAnimalPhoto';
import './public-animal-gallery.css';
function exact(value:unknown,keys:string[]):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype&&Reflect.ownKeys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));}
function valid(value:unknown):value is PublicAnimalGalleryMetadata{
 if(!exact(value,['publicId','galleryVersion','photos'])||typeof value.publicId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value.publicId)||typeof value.galleryVersion!=='string'||!/^[a-f0-9]{64}$/.test(value.galleryVersion)||!Array.isArray(value.photos)||value.photos.length>40)return false;
 return value.photos.every((photo,position)=>exact(photo,['position','alt','width','height'])&&photo.position===position&&!Object.is(photo.position,-0)&&typeof photo.alt==='string'&&photo.alt.isWellFormed()&&[...photo.alt].length<=500&&new TextEncoder().encode(photo.alt).byteLength<=2000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(photo.alt)&&typeof photo.width==='number'&&Number.isSafeInteger(photo.width)&&photo.width>=1&&photo.width<=640&&typeof photo.height==='number'&&Number.isSafeInteger(photo.height)&&photo.height>=1&&photo.height<=16384&&photo.width*photo.height<=40000000);
}
function Gallery({metadata}:{metadata:PublicAnimalGalleryMetadata}){
 const [position,setPosition]=useState(0),[failedPosition,setFailedPosition]=useState<number|null>(null),photo=metadata.photos[position]!;
 const mounted=useRef(true),composing=useRef(false),choices=useRef<(HTMLButtonElement|null)[]>([]);
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;composing.current=false;};},[]);
 const available=(button:HTMLButtonElement)=>mounted.current&&button.isConnected&&!button.disabled&&!button.matches(':disabled')&&!composing.current&&!button.closest('[inert],[aria-disabled="true"]');
 const select=(next:number,button:HTMLButtonElement)=>{if(!available(button))return;if(next!==position)setFailedPosition(null);setPosition(next);};
 const navigate=(event:ReactKeyboardEvent<HTMLButtonElement>,from:number)=>{
  const button=event.currentTarget;
  if(choices.current[from]!==button||!available(button)||event.nativeEvent.isComposing||event.keyCode===229||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
  let next:number;
  switch(event.key){
   case 'ArrowLeft':case 'ArrowUp':next=(from+metadata.photos.length-1)%metadata.photos.length;break;
   case 'ArrowRight':case 'ArrowDown':next=(from+1)%metadata.photos.length;break;
   case 'Home':next=0;break;
   case 'End':next=metadata.photos.length-1;break;
   default:return;
  }
  const target=choices.current[next];if(!target||!available(target))return;
  event.preventDefault();select(next,button);target.focus();
 };
 return <section className="weact-animal-gallery" aria-label="친구 사진 갤러리" onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}}>
  <PublicAnimalPhoto publicId={metadata.publicId} variant="card_640" position={position} galleryVersion={metadata.galleryVersion} alt={photo.alt} onFailure={()=>setFailedPosition(position)}/>
  {failedPosition===position&&<p className="weact-animal-gallery__recovery"><a href={'/public/animals/'+metadata.publicId}>사진 다시 확인하기</a></p>}
  <p className="weact-animal-gallery__position" role="status" aria-live="polite" aria-atomic="true">사진 {metadata.photos.length}장 중 {position+1}번째</p>
  {metadata.photos.length>1&&<>
   <div className="weact-animal-gallery__navigation"><button type="button" disabled={position===0} onClick={event=>select(Math.max(0,position-1),event.currentTarget)}>이전 사진</button><button type="button" disabled={position===metadata.photos.length-1} onClick={event=>select(Math.min(metadata.photos.length-1,position+1),event.currentTarget)}>다음 사진</button></div>
   <div className="weact-animal-gallery__choices" role="group" aria-label="사진 선택">{metadata.photos.map(photo=><button key={photo.position} ref={button=>{choices.current[photo.position]=button;}} type="button" tabIndex={position===photo.position?0:-1} aria-label={`${photo.position+1}번째 사진 선택`} aria-pressed={position===photo.position} onKeyDown={event=>navigate(event,photo.position)} onClick={event=>select(photo.position,event.currentTarget)}>{photo.position+1}</button>)}</div>
  </>}
 </section>;
}
/** Props-only metadata. Images use the fixed current-public BFF route, never native URLs. */
export function PublicAnimalGallery({metadata}:{metadata:PublicAnimalGalleryMetadata}){
 if(!valid(metadata)||metadata.photos.length===0)return null;
 return <Gallery key={JSON.stringify(metadata)} metadata={metadata}/>;
}
