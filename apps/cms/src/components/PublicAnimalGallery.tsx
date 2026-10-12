'use client';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {KeyboardEvent as ReactKeyboardEvent} from 'react';
import type {PublicAnimalGalleryMetadata} from '@/contracts/public-animal-gallery';
import {PublicAnimalPhoto} from './PublicAnimalPhoto';
import './public-animal-gallery.css';
function exact(value:unknown,keys:string[]):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype&&Reflect.ownKeys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));}
function valid(value:unknown):value is PublicAnimalGalleryMetadata{
 if(!exact(value,['publicId','galleryVersion','photos'])||typeof value.publicId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value.publicId)||typeof value.galleryVersion!=='string'||!/^[a-f0-9]{64}$/.test(value.galleryVersion)||!Array.isArray(value.photos)||value.photos.length>40)return false;
 return value.photos.every((photo,position)=>exact(photo,['position','alt','width','height'])&&photo.position===position&&!Object.is(photo.position,-0)&&typeof photo.alt==='string'&&photo.alt.isWellFormed()&&[...photo.alt].length<=500&&new TextEncoder().encode(photo.alt).byteLength<=2000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(photo.alt)&&typeof photo.width==='number'&&Number.isSafeInteger(photo.width)&&photo.width>=1&&photo.width<=640&&typeof photo.height==='number'&&Number.isSafeInteger(photo.height)&&photo.height>=1&&photo.height<=16384&&photo.width*photo.height<=40000000);
}
function Thumbnail({src,number}:{src:string;number:number}){
 const [failed,setFailed]=useState(false);
 return failed?<span className="weact-animal-gallery__thumbnail-fallback">{number}</span>:<img src={src} alt="" loading="lazy" decoding="async" onError={()=>setFailed(true)}/>;
}
function Gallery({metadata}:{metadata:PublicAnimalGalleryMetadata}){
 const [readyPosition,setReadyPosition]=useState<number|null>(null),[position,setPosition]=useState(0),[failedPosition,setFailedPosition]=useState<number|null>(null),photo=metadata.photos[position]!;
 const [playing,setPlaying]=useState(true),[hovered,setHovered]=useState(false),[focused,setFocused]=useState(false),[hidden,setHidden]=useState(false),[reduced,setReduced]=useState(false),[inView,setInView]=useState(true),[isComposing,setIsComposing]=useState(false);
 const root=useRef<HTMLElement>(null),touch=useRef<{x:number;y:number}|null>(null);
 const mounted=useRef(true),composing=useRef(false),choices=useRef<(HTMLButtonElement|null)[]>([]);
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;composing.current=false;};},[]);
 useEffect(()=>{
  const visibility=()=>setHidden(document.visibilityState==='hidden');visibility();document.addEventListener('visibilitychange',visibility);
  const media=window.matchMedia?.('(prefers-reduced-motion: reduce)'),motion=()=>{const value=media?.matches??false;setReduced(value);if(value)setPlaying(false);};motion();media?.addEventListener('change',motion);
  return()=>{document.removeEventListener('visibilitychange',visibility);media?.removeEventListener('change',motion);};
 },[]);
 useEffect(()=>{
  const stage=root.current?.querySelector('.weact-animal-gallery__stage');if(!stage)return;
  const sync=()=>{const img=stage.querySelector<HTMLImageElement>('.weact-animal-photo--ready img');setReadyPosition(img?.getAttribute('src')?.includes('position='+position+'&galleryVersion='+metadata.galleryVersion)?position:null);};
  const observer=new MutationObserver(sync);observer.observe(stage,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});sync();return()=>observer.disconnect();
 },[position,metadata.galleryVersion]);
 useEffect(()=>{if(!root.current||typeof IntersectionObserver==='undefined')return;const observer=new IntersectionObserver(entries=>{if(entries[0])setInView(entries[0].isIntersecting);},{threshold:0.1});observer.observe(root.current);return()=>observer.disconnect();},[]);
 useEffect(()=>{
  if(readyPosition!==position||!inView||isComposing||!playing||hovered||focused||hidden||metadata.photos.length<2||failedPosition===position)return;
  const timer=setTimeout(()=>{if(!mounted.current||composing.current||!root.current?.isConnected||root.current.closest('[inert],[aria-disabled="true"]'))return;setFailedPosition(null);setReadyPosition(null);setPosition(p=>(p+1)%metadata.photos.length);},5000);
  return()=>clearTimeout(timer);
 },[playing,hovered,focused,hidden,position,failedPosition,metadata.photos.length,inView,isComposing,readyPosition]);
 useEffect(()=>{
  const button=choices.current[position],strip=button?.parentElement;if(!button||!strip)return;
  const sync=()=>{const left=button.offsetLeft-strip.offsetLeft;if(left<strip.scrollLeft)strip.scrollTo?.({left,behavior:reduced?'auto':'smooth'});else if(left+button.offsetWidth>strip.scrollLeft+strip.clientWidth)strip.scrollTo?.({left:left+button.offsetWidth-strip.clientWidth,behavior:reduced?'auto':'smooth'});};
  sync();if(typeof ResizeObserver==='undefined')return;const observer=new ResizeObserver(sync);observer.observe(strip);return()=>observer.disconnect();
 },[position,reduced]);
 const available=(button:HTMLButtonElement)=>mounted.current&&button.isConnected&&!button.disabled&&!button.matches(':disabled')&&!composing.current&&!button.closest('[inert],[aria-disabled="true"]');
 const select=(next:number,button:HTMLButtonElement)=>{if(!available(button))return;setPlaying(false);if(next!==position){setFailedPosition(null);setReadyPosition(null);}setPosition(next);};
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
 return <section ref={root} className="weact-animal-gallery" aria-label="친구 사진 갤러리" aria-roledescription="캐러셀" onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)} onFocusCapture={()=>setFocused(true)} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setFocused(false);}} onCompositionStart={()=>{composing.current=true;setIsComposing(true);}} onCompositionEnd={()=>{composing.current=false;setIsComposing(false);}}>
  <div className="weact-animal-gallery__stage" role="group" aria-roledescription="슬라이드" aria-label={`${position+1} / ${metadata.photos.length}`}  onTouchStart={event=>{const p=event.touches[0];if(p)touch.current={x:p.clientX,y:p.clientY};}} onTouchEnd={event=>{const start=touch.current,end=event.changedTouches[0];touch.current=null;if(!start||!end||composing.current||metadata.photos.length<2)return;const dx=end.clientX-start.x,dy=end.clientY-start.y;if(Math.abs(dx)<50||Math.abs(dx)<=Math.abs(dy))return;setPlaying(false);setFailedPosition(null);setReadyPosition(null);setPosition(p=>(p+(dx<0?1:-1)+metadata.photos.length)%metadata.photos.length);}}>
   <PublicAnimalPhoto publicId={metadata.publicId} variant="card_640" position={position} galleryVersion={metadata.galleryVersion} alt={photo.alt} onFailure={()=>{setFailedPosition(position);setPlaying(false);}}/>
   {metadata.photos.length>1&&<div className="weact-animal-gallery__navigation"><button type="button" aria-label="이전 사진" onClick={event=>select((position+metadata.photos.length-1)%metadata.photos.length,event.currentTarget)}><span aria-hidden="true">‹</span></button><button type="button" aria-label="다음 사진" onClick={event=>select((position+1)%metadata.photos.length,event.currentTarget)}><span aria-hidden="true">›</span></button></div>}
   <span className="weact-animal-gallery__counter" aria-hidden="true">{String(position+1).padStart(2,'0')} / {String(metadata.photos.length).padStart(2,'0')}</span>
  </div>
  {failedPosition===position&&<p className="weact-animal-gallery__recovery"><a href={'/public/animals/'+metadata.publicId}>사진 다시 확인하기</a></p>}
  <div className="weact-animal-gallery__caption">
   <p className="weact-animal-gallery__position" role="status" aria-live={playing?'off':'polite'} aria-atomic="true">사진 {metadata.photos.length}장 중 {position+1}번째</p>
   {metadata.photos.length>1&&<button className="weact-animal-gallery__play" type="button" aria-label={playing?'자동 재생 일시정지':'자동 재생 시작'} onClick={event=>{if(available(event.currentTarget)){setFocused(false);setPlaying(p=>!p);}}}><span aria-hidden="true">{playing?'Ⅱ':'▶'}</span>{playing?'일시정지':'자동 재생'}</button>}
  </div>
  {metadata.photos.length>1&&<div className="weact-animal-gallery__choices" role="group" aria-label="사진 선택">{metadata.photos.map(photo=><button key={photo.position} ref={button=>{choices.current[photo.position]=button;}} type="button" tabIndex={position===photo.position?0:-1} aria-label={`${photo.position+1}번째 사진 선택`} aria-pressed={position===photo.position} onKeyDown={event=>navigate(event,photo.position)} onClick={event=>select(photo.position,event.currentTarget)}><Thumbnail src={'/public/animal-photos/'+metadata.publicId+'?variant=card_320&position='+photo.position+'&galleryVersion='+metadata.galleryVersion} number={photo.position+1}/></button>)}</div>}
 </section>;
}
/** Props-only metadata. Images use the fixed current-public BFF route, never native URLs. */
export function PublicAnimalGallery({metadata}:{metadata:PublicAnimalGalleryMetadata}){
 if(!valid(metadata)||metadata.photos.length===0)return null;
 return <Gallery key={JSON.stringify(metadata)} metadata={metadata}/>;
}
