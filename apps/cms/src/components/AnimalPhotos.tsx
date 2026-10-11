'use client';
import {useEffect,useRef,useState} from 'react';
import type {PublicAnimalGalleryMetadata} from '@/contracts/public-animal-gallery';
import {PublicAnimalGallery} from './PublicAnimalGallery';

const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const MAX_BYTES=512*1024;
type GalleryResponse={id:string;version:number;gallery:PublicAnimalGalleryMetadata|null};
type State={owner:string;loading:boolean;loaded:boolean;gallery:PublicAnimalGalleryMetadata|null;error:string|null;status:number|null};
function validGallery(value:unknown,id:string):value is PublicAnimalGalleryMetadata{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)return false;
 const root=value as Record<string,unknown>;
 if(Reflect.ownKeys(root).length!==3||root.publicId!==id||typeof root.galleryVersion!=='string'||!/^[a-f0-9]{64}$/.test(root.galleryVersion)||!Array.isArray(root.photos)||root.photos.length>40)return false;
 return root.photos.every((photo,position)=>{
  if(!photo||typeof photo!=='object'||Array.isArray(photo)||Object.getPrototypeOf(photo)!==Object.prototype)return false;
  const item=photo as Record<string,unknown>;
  return Reflect.ownKeys(item).length===4&&item.position===position&&typeof item.alt==='string'&&item.alt.isWellFormed()&&[...item.alt].length<=500&&new TextEncoder().encode(item.alt).byteLength<=2000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(item.alt)&&Number.isSafeInteger(item.width)&&Number(item.width)>=1&&Number(item.width)<=640&&Number.isSafeInteger(item.height)&&Number(item.height)>=1&&Number(item.height)<=16384&&Number(item.width)*Number(item.height)<=40000000;
 });
}
function validResponse(value:unknown,id:string,version:number):value is GalleryResponse{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)return false;
 const root=value as Record<string,unknown>;
 return Reflect.ownKeys(root).length===3&&root.id===id&&root.version===version&&(root.gallery===null||validGallery(root.gallery,id));
}
function errorMessage(status:number){return status===401?'로그인이 필요합니다.':status===403?'개체 자료를 열람할 권한이 없습니다.':status===409?'개체 자료가 변경되었습니다. 목록에서 개체 상세를 다시 열어 주세요.':'사진을 불러오지 못했습니다. 다시 시도해 주세요.';}
export function AnimalPhotos({id,version,onAuthorityDenied}:{id:string;version:number;onAuthorityDenied?:(status:401|403)=>void}){
 const owner=id+':'+version,[state,setState]=useState<State>({owner,loading:false,loaded:false,gallery:null,error:null,status:null}),denied=useRef(onAuthorityDenied),request=useRef<AbortController|null>(null);denied.current=onAuthorityDenied;
 const visible=state.owner===owner?state:{owner,loading:false,loaded:false,gallery:null,error:null,status:null};
 useEffect(()=>{request.current?.abort();request.current=null;setState({owner,loading:false,loaded:false,gallery:null,error:null,status:null});return()=>{request.current?.abort();request.current=null;};},[owner]);
 async function load(){
  if(!UUID.test(id)||!Number.isSafeInteger(version)||version<1||visible.loading)return;
  request.current?.abort();const controller=new AbortController();request.current=controller;setState({owner,loading:true,loaded:false,gallery:null,error:null,status:null});
  try{
   const response=await fetch('/api/cms/animals/'+id+'/photos?version='+version,{method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Accept:'application/json'}});
   if(controller.signal.aborted)return;
   if(response.status!==200){const status=response.status;setState({owner,loading:false,loaded:false,gallery:null,error:errorMessage(status),status});if(status===401||status===403)denied.current?.(status);return;}
   if(response.redirected||!/^application\/json(?:\s*;|$)/i.test(response.headers.get('content-type')??''))throw new Error();
   const length=response.headers.get('content-length');if(length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>MAX_BYTES))throw new Error();
   const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.byteLength>MAX_BYTES||length!==null&&bytes.byteLength!==Number(length))throw new Error();
   const value:unknown=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));if(controller.signal.aborted)return;if(!validResponse(value,id,version))throw new Error();
   setState({owner,loading:false,loaded:true,gallery:value.gallery,error:null,status:null});
  }catch{if(!controller.signal.aborted)setState({owner,loading:false,loaded:false,gallery:null,error:errorMessage(503),status:503});}
 }
 return <section className="animal-workspace__photos" aria-label="개체 사진"><h3>공개 승인 사진</h3>
  {!visible.loaded&&!visible.loading&&<button type="button" className="button" onClick={()=>void load()}>사진 불러오기</button>}
  {visible.loading&&<p role="status">공개 사진 자료를 불러오는 중…</p>}
  {visible.error&&<><p role="alert">{visible.error}</p><button type="button" className="button" onClick={()=>void load()}>사진 다시 불러오기</button></>}
  {visible.loaded&&(visible.gallery?.photos.length? <PublicAnimalGallery metadata={visible.gallery}/>:<p role="status">공개 권리가 확인된 사진이 없습니다.</p>)}
 </section>;
}
