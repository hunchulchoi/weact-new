'use client';
import {useEffect,useRef,useState} from 'react';
import {useViewportImage} from '@/lib/use-viewport-image';
import {acquireImageRequest} from '@/lib/image-request-scheduler';
import './public-story-photo.css';
export type PublicStoryPhotoProps={publicId:string;documentVersion:string;variant:'card_320'|'card_640';alt:string};
function valid(props:PublicStoryPhotoProps):boolean{
 return typeof props.publicId==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(props.publicId)&&typeof props.documentVersion==='string'&&/^sha256:[a-f0-9]{64}$/.test(props.documentVersion)&&['card_320','card_640'].includes(props.variant)&&typeof props.alt==='string'&&props.alt.isWellFormed()&&[...props.alt].length<=500&&new TextEncoder().encode(props.alt).byteLength<=2000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(props.alt);
}
function Photo({src,alt,variant}:{src:string;alt:string;variant:PublicStoryPhotoProps['variant']}){
 const {ref,visible}=useViewportImage();
 const [state,setState]=useState<'loading'|'ready'|'error'>('loading'),[started,setStarted]=useState(false);
 const release=useRef<(()=>void)|null>(null);
 useEffect(()=>{
  if(!visible)return;let live=true;setStarted(false);
  const cancel=acquireImageRequest(()=>{if(live)setStarted(true);});release.current=cancel;
  return()=>{live=false;if(release.current===cancel)release.current=null;cancel();setStarted(false);};
 },[visible]);
 const complete=()=>{const cancel=release.current;release.current=null;cancel?.();};
 return <div ref={ref} className={'weact-public-story-photo weact-public-story-photo--'+variant+' weact-public-story-photo--'+state}>
  {state==='error'?<p className="weact-public-story-photo__fallback">사진을 불러올 수 없습니다.</p>:<>
   <img src={started?src:undefined} alt={alt} loading="lazy" decoding="async" onLoad={()=>{if(started){setState('ready');complete();}}} onError={()=>{if(started){setState('error');complete();}}}/>
   {visible&&state==='loading'&&<p role="status" className="weact-public-story-photo__loading">{started?'사진을 불러오는 중…':'사진을 불러올 준비 중…'}</p>}
  </>}
 </div>;
}
/** Browser URLs are derived solely from the current public document proof. No external image URL is accepted. */
export function PublicStoryPhoto(props:PublicStoryPhotoProps){
 if(!valid(props))return <div className="weact-public-story-photo weact-public-story-photo--error"><p className="weact-public-story-photo__fallback">사진을 불러올 수 없습니다.</p></div>;
 const src='/public/photos/'+props.publicId+'?'+new URLSearchParams({documentVersion:props.documentVersion,variant:props.variant});
 return <Photo src={src} alt={props.alt} variant={props.variant} key={src}/>;
}
