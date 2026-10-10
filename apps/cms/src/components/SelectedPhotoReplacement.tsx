'use client';
import {useEffect,useState} from 'react';
import type {CmsMediaLibraryItem} from '@/contracts/media-library';
import {DocumentMedia} from './document-media';
import './selected-photo-replacement.css';

export function SelectedPhotoReplacement({resource,id,enabled,onReplace}:{resource:string;id:string;enabled:boolean;onReplace:(asset:CmsMediaLibraryItem)=>boolean}){
 const [open,setOpen]=useState(false),[error,setError]=useState(false);
 useEffect(()=>{if(!enabled){setOpen(false);setError(false);}},[enabled]);
 return <div className="be-photo-replacement">
  <button type="button" disabled={!enabled} aria-expanded={open && enabled} onClick={()=>{setOpen(value=>!value);setError(false);}}>선택한 사진 교체</button>
  {open && enabled && <section aria-label="선택한 사진 교체">
   <h3>현재 글의 다른 사진으로 교체</h3>
   <p>대체 텍스트와 설명은 유지됩니다. 선택한 본문 사진만 교체하며 대표 사진은 바꾸지 않습니다.</p>
   <DocumentMedia resource={resource} id={id} enabled insertLabel="이 사진으로 교체" onInsert={asset=>{
    if(!enabled)return;
    if(onReplace(asset)){setOpen(false);setError(false);}else setError(true);
   }}/>
   {error && <p role="alert">사진을 교체할 수 없습니다. 현재 사진을 다시 선택해 주세요.</p>}
   <button type="button" onClick={()=>{setOpen(false);setError(false);}}>사진 교체 닫기</button>
  </section>}
 </div>;
}
