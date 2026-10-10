'use client';
import {useEffect,useRef,useState} from 'react';
import './public-article-photo.css';

export type PublicArticlePhotoProps={publicId:string;documentVersion:string};
function Failure(){return <p className="weact-article-photo__fallback">글 사진을 불러올 수 없습니다.</p>;}
function Photo({src}:{src:string}){
 const [state,setState]=useState<'loading'|'ready'|'error'>('loading'),[dimensions,setDimensions]=useState<{width:number;height:number}|null>(null);
 const image=useRef<HTMLImageElement>(null),mounted=useRef(true),generation=useRef(0),active=useRef<AbortController|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;active.current?.abort();};},[]);
 const fail=(img:HTMLImageElement)=>{if(!mounted.current || image.current!==img)return;generation.current++;active.current?.abort();active.current=null;setDimensions(null);setState('error');};
 const load=async(img:HTMLImageElement)=>{
  if(!mounted.current || image.current!==img || img.getAttribute('src')!==src)return;
  active.current?.abort();const controller=new AbortController(),own=++generation.current;active.current=controller;
  let timer:ReturnType<typeof setTimeout>|undefined,abortListener:(()=>void)|undefined;
  const current=()=>mounted.current && generation.current===own && image.current===img && img.getAttribute('src')===src && !controller.signal.aborted;
  try{
   if(typeof img.decode!=='function')throw new Error('Decode unavailable');
   const timeout=new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(new Error('Decode deadline')),5000);});
   const aborted=new Promise<never>((_resolve,reject)=>{abortListener=()=>reject(new Error('Decode cancelled'));controller.signal.addEventListener('abort',abortListener,{once:true});});
   await Promise.race([img.decode(),timeout,aborted]);
   if(!current())return;
   const width=img.naturalWidth,height=img.naturalHeight;
   if(!Number.isSafeInteger(width)||width<1||width>640||!Number.isSafeInteger(height)||height<1||height>16384||width*height>40000000)throw new Error('Invalid decoded dimensions');
   setDimensions({width,height});setState('ready');
  }catch{if(current())fail(img);}
  finally{if(timer!==undefined)clearTimeout(timer);if(abortListener)controller.signal.removeEventListener('abort',abortListener);if(active.current===controller)active.current=null;}
 };
 return <figure className={'weact-article-photo weact-article-photo--'+state} aria-label="글 사진">
  <figcaption>글 사진</figcaption>
  {state==='error'?<Failure/>:<>
   <img ref={image} src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" width={dimensions?.width} height={dimensions?.height}
    onLoad={event=>void load(event.currentTarget)} onError={event=>fail(event.currentTarget)}/>
   {state==='loading'&&<p role="status" className="weact-article-photo__loading">글 사진을 불러오는 중…</p>}
  </>}
 </figure>;
}
/** The adjacent article heading identifies this decorative selection, not an invented original ALT. */
export function PublicArticlePhoto({publicId,documentVersion}:PublicArticlePhotoProps){
 if(typeof publicId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(publicId)
  ||typeof documentVersion!=='string'||!/^sha256:[a-f0-9]{64}$/.test(documentVersion))return <figure className="weact-article-photo weact-article-photo--error" aria-label="글 사진"><figcaption>글 사진</figcaption><Failure/></figure>;
 const src='/public/photos/'+publicId+'?'+new URLSearchParams({documentVersion,variant:'card_640'});
 return <Photo key={src} src={src}/>;
}
