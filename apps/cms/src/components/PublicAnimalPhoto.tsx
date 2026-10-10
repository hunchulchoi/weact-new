'use client';
import {useEffect,useRef,useState} from 'react';
import './public-animal-photo.css';

export type PublicAnimalPhotoProps={publicId:string;variant?:'card_320'|'card_640';position?:number;alt?:string};
type Variant=NonNullable<PublicAnimalPhotoProps['variant']>;
function Failure(){return <p className="weact-animal-photo__fallback">친구 사진을 불러올 수 없습니다.</p>;}
function Photo({src,variant,alt}:{src:string;variant:Variant;alt:string}){
 const [state,setState]=useState<'loading'|'ready'|'error'>('loading'),[dimensions,setDimensions]=useState<{width:number;height:number}|null>(null);
 const image=useRef<HTMLImageElement>(null),mounted=useRef(true),generation=useRef(0),active=useRef<AbortController|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;generation.current++;active.current?.abort();};},[]);
 const matches=(img:HTMLImageElement)=>mounted.current&&image.current===img&&img.getAttribute('src')===src;
 const fail=(img:HTMLImageElement)=>{
  if(!matches(img))return;generation.current++;active.current?.abort();active.current=null;setDimensions(null);setState('error');
 };
 const load=async(img:HTMLImageElement)=>{
  if(!matches(img))return;
  active.current?.abort();const controller=new AbortController(),own=++generation.current;active.current=controller;
  setDimensions(null);setState('loading');
  let timer:ReturnType<typeof setTimeout>|undefined,abortListener:(()=>void)|undefined;
  const current=()=>matches(img)&&generation.current===own&&!controller.signal.aborted;
  try{
   if(typeof img.decode!=='function')throw new Error('Decode unavailable');
   const timeout=new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(new Error('Decode deadline')),5000);});
   const cancelled=new Promise<never>((_resolve,reject)=>{abortListener=()=>reject(new Error('Decode cancelled'));controller.signal.addEventListener('abort',abortListener,{once:true});});
   await Promise.race([img.decode(),timeout,cancelled]);
   if(!current())return;
   const width=img.naturalWidth,height=img.naturalHeight;
   if(!Number.isSafeInteger(width)||width<1||width>(variant==='card_320'?320:640)||!Number.isSafeInteger(height)||height<1||height>16384||width*height>40000000||(variant==='card_320'&&width!==height))throw new Error('Invalid decoded dimensions');
   setDimensions({width,height});setState('ready');
  }catch{if(current())fail(img);}
  finally{
   if(timer!==undefined)clearTimeout(timer);if(abortListener)controller.signal.removeEventListener('abort',abortListener);if(active.current===controller)active.current=null;
  }
 };
 return <figure className={'weact-animal-photo weact-animal-photo--'+variant+' weact-animal-photo--'+state} aria-label="친구 사진">
  <figcaption>친구 사진</figcaption>
  <div className="weact-animal-photo__frame">{state==='error'?<Failure/>:<>
   <img ref={image} src={src} alt={alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" width={dimensions?.width} height={dimensions?.height}
    onLoad={event=>void load(event.currentTarget)} onError={event=>fail(event.currentTarget)}/>
   {state==='loading'&&<p className="weact-animal-photo__loading" role="status">친구 사진을 불러오는 중…</p>}
  </>}</div>
 </figure>;
}
/** Default cards stay decorative. Explicit selected positions may carry validated gallery ALT. */
export function PublicAnimalPhoto({publicId,variant='card_640',position,alt}:PublicAnimalPhotoProps){
 if(typeof publicId!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(publicId)||!['card_320','card_640'].includes(variant)||(position!==undefined&&(!Number.isSafeInteger(position)||Object.is(position,-0)||position<0||position>39))||(position!==undefined&&alt!==undefined&&(typeof alt!=='string'||!alt.isWellFormed()||[...alt].length>500||new TextEncoder().encode(alt).byteLength>2000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(alt))))return <figure className="weact-animal-photo weact-animal-photo--error" aria-label="친구 사진"><figcaption>친구 사진</figcaption><Failure/></figure>;
 const src='/public/animal-photos/'+publicId+'?variant='+variant+(position===undefined?'':'&position='+position);
 return <Photo key={src} src={src} variant={variant} alt={position===undefined?'':alt??''}/>;
}
