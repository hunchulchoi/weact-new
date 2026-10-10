'use client';
import { useEffect, useId, useRef, useState } from 'react';
import type { CmsMediaIdentity } from '@/contracts/media';
import type { CmsMediaLibraryPage, CmsMediaLibraryItem } from '@/contracts/media-library';
import { normalizeEditorMediaUrl } from '@/lib/cms-editor-media-url';
import { cmsPhotoAttrsFromAsset } from '@/lib/editor/cms-photo';
import './document-media.css';
const ERRORS:Record<string,string>={AUTH_REQUIRED:'로그인이 필요합니다.',FORBIDDEN:'사진을 볼 권한이 없습니다.',NOT_FOUND:'사진을 찾을 수 없습니다.'};
function thumbnailUrl(identity:CmsMediaIdentity,resource:string,id:string):string|null {
  if(!identity || identity.resource!==resource || identity.id!==id)return null;
  return normalizeEditorMediaUrl('/api/cms/media?'+new URLSearchParams({resource:identity.resource,id:identity.id,
    attachment:String(identity.attachment),uuid:identity.uuid,version:String(identity.version),sha:identity.sha,variant:identity.variant}));
}
type Props={resource:string;id:string;enabled?:boolean;insertLabel?:string;onInsert?:(asset:CmsMediaLibraryItem,token:string)=>void;onFeatured?:(asset:CmsMediaLibraryItem,token:string)=>void;onInsertGallery?:(assets:CmsMediaLibraryItem[],token:string)=>void};
function selectable(item:CmsMediaLibraryItem,resource:string,id:string):boolean {
  try{cmsPhotoAttrsFromAsset(item,{resource,id});return true;}catch{return false;}
}
function SavedPhoto({item,resource,id,enabled,insertLabel='본문에 넣기',onInsert,onFeatured,onInsertGallery,checked,selectionOrder,onCheck}:Props&{item:CmsMediaLibraryItem;checked:boolean;selectionOrder:number;onCheck:(checked:boolean)=>void}) {
  const [failed,setFailed]=useState(false);const selectionDescription=useId();
  const src=item.thumbnail.variant==='card_320'?thumbnailUrl(item.thumbnail,resource,id):null;
  return <li data-media-attachment={item.id} aria-label={'사진 '+item.id}><figure>{src && !failed?<img src={src} alt={item.alt || '저장된 사진'} loading="lazy" onError={()=>setFailed(true)}/>:<p>사진을 확인할 수 없습니다.</p>}
    <figcaption>{item.caption || item.alt || '설명 없는 사진'}</figcaption></figure>
    {enabled && selectable(item,resource,id) && <div className="dm-choices">
      {onInsert && <button type="button" className="button" onClick={()=>onInsert(item,crypto.randomUUID())}>{insertLabel}</button>}
      {onFeatured && <button type="button" className="button" onClick={()=>onFeatured(item,crypto.randomUUID())}>대표 사진으로 선택</button>}
      {onInsertGallery && <label><input type="checkbox" aria-label={(item.caption || item.alt || '사진 '+item.id)+' 갤러리 선택'} checked={checked} aria-describedby={checked?selectionDescription:undefined} onChange={e=>onCheck(e.target.checked)}/><span>갤러리 선택</span>{checked&&<span id={selectionDescription} className="dm-selection-order">선택 순서 {selectionOrder}번</span>}</label>}
    </div>}</li>;
}
function OwnerDocumentMedia({resource,id,enabled=false,insertLabel,onInsert,onFeatured,onInsertGallery}:Props) {
  const region=useId();const [open,setOpen]=useState(false);const [page,setPage]=useState(1);const [retry,setRetry]=useState(0);
  const toggleRef=useRef<HTMLButtonElement>(null);
  const sectionRef=useRef<HTMLElement>(null);
  const [result,setResult]=useState<CmsMediaLibraryPage|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState<string|null>(null);
  const [selected,setSelected]=useState<number[]>([]);
  useEffect(()=>{if(!enabled||!onInsertGallery)setSelected([]);},[enabled,onInsertGallery]);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();setBusy(true);setError(null);setResult(null);setSelected([]);
    const load=async()=>{
      try {
        const response=await fetch('/api/cms/media-library?'+new URLSearchParams({resource,id,page:String(page),perPage:'20'}),{cache:'no-store',credentials:'same-origin',signal:controller.signal});
        if(!response.ok){const data=await response.json().catch(()=>null);throw new Error(ERRORS[data?.error?.code]??'사진을 불러올 수 없습니다. 다시 시도해 주세요.');}
        const data:CmsMediaLibraryPage=await response.json();
        if(data.resource!==resource || data.id!==id || data.page!==page || data.perPage!==20 || !Array.isArray(data.items) || data.items.length>20 || data.items.some(item=>!item||!Number.isSafeInteger(item.id)||item.id<1) || new Set(data.items.map(item=>item.id)).size!==data.items.length)throw new Error('사진을 불러올 수 없습니다. 다시 시도해 주세요.');
        if(!controller.signal.aborted)setResult(data);
      }catch(e){if(!controller.signal.aborted)setError(e instanceof Error && Object.values(ERRORS).includes(e.message)?e.message:'사진을 불러올 수 없습니다. 다시 시도해 주세요.');}
      finally{if(!controller.signal.aborted)setBusy(false);}
    };
    void load();return()=>controller.abort();
  },[open,resource,id,page,retry]);
  const currentResult=result&&!busy&&!error&&result.resource===resource&&result.id===id&&result.page===page?result:null;
  // Keep the exact saved assets in click order; never reconstruct identities or text.
  const gallery=enabled&&onInsertGallery&&currentResult?selected.map(attachment=>currentResult.items.find(item=>item.id===attachment)).filter((item):item is CmsMediaLibraryItem=>item!==undefined&&selectable(item,resource,id)):[];
  const canInsertGallery=Boolean(enabled&&onInsertGallery&&currentResult&&selected.length>=2&&selected.length<=20&&gallery.length===selected.length&&new Set(selected).size===selected.length);
  const selectablePhotos=enabled&&onInsertGallery&&currentResult?currentResult.items.filter(item=>selectable(item,resource,id)):[];
  const canSelectAll=selectablePhotos.some(item=>!selected.includes(item.id));
  const select=(item:CmsMediaLibraryItem,checked:boolean)=>{
    if(!enabled||!onInsertGallery||!currentResult||!selectable(item,resource,id))return;
    setSelected(rows=>checked?(rows.includes(item.id)||rows.length>=20?rows:[...rows,item.id]):rows.filter(attachment=>attachment!==item.id));
  };
  const insertGallery=()=>{if(canInsertGallery&&onInsertGallery)onInsertGallery(gallery,crypto.randomUUID());};
  const selectAllGallery=()=>{
    if(!enabled||!onInsertGallery||!currentResult||!canSelectAll||sectionRef.current?.closest('[inert]'))return;
    const firstNew=selectablePhotos.find(item=>!selected.includes(item.id));
    setSelected(rows=>{const additions=selectablePhotos.filter(item=>!rows.includes(item.id)).map(item=>item.id);return additions.length?[...rows,...additions].slice(0,20):rows;});
    const firstChoice=sectionRef.current?.querySelector<HTMLInputElement>('[data-media-attachment="'+firstNew?.id+'"] input[type="checkbox"]');
    if(firstChoice?.isConnected&&!firstChoice.disabled&&!firstChoice.closest('[inert]'))firstChoice.focus();
  };
  const clearGallerySelection=()=>{
    if(!enabled||!onInsertGallery||!currentResult||!selected.length||sectionRef.current?.closest('[inert]'))return;
    const firstChoice=sectionRef.current?.querySelector<HTMLInputElement>('[data-media-attachment="'+selected[0]+'"] input[type="checkbox"]');
    setSelected([]);
    if(firstChoice?.isConnected&&!firstChoice.disabled&&!firstChoice.closest('[inert]'))firstChoice.focus();
  };
  const recoverFirstPage=()=>{
    if(!currentResult||currentResult.items.length||page===1)return;
    setPage(1);setResult(null);setSelected([]);toggleRef.current?.focus();
  };
  return <div className="dm">
    <button ref={toggleRef} type="button" className="button" aria-expanded={open} aria-controls={region} onClick={()=>{setOpen(!open);setPage(1);setResult(null);setSelected([]);}}>사진 목록</button>
    {open && <section ref={sectionRef} id={region} aria-label="저장된 사진">
      <h2>현재 글에 저장된 사진</h2>
      {busy && <p role="status"><span className="dm-spinner" aria-hidden="true"/>사진을 불러오고 있습니다.</p>}
      {error && <><p role="alert">{error}</p><button type="button" className="button" onClick={()=>setRetry(n=>n+1)}>다시 시도</button></>}
      {currentResult && <>{currentResult.items.length?<ul className="dm-grid">{currentResult.items.map(item=><SavedPhoto key={item.id} item={item} resource={resource} id={id} enabled={enabled} insertLabel={insertLabel} onInsert={onInsert} onFeatured={onFeatured} onInsertGallery={onInsertGallery} checked={selected.includes(item.id)} selectionOrder={selected.indexOf(item.id)+1} onCheck={checked=>select(item,checked)}/>)}</ul>:<div className="dm-empty"><p>{page===1?'저장된 사진이 없습니다.':'이 페이지에 저장된 사진이 없습니다.'}</p>{page>1&&<button type="button" className="button" onClick={recoverFirstPage}>첫 사진 페이지로</button>}</div>}
      {enabled && onInsertGallery && <div className="dm-gallery-selection"><p className="dm-gallery-guide">현재 페이지에서 선택한 순서대로 갤러리에 넣습니다. (2~20장)</p><p className="dm-gallery-guide">모두 선택은 먼저 고른 순서를 유지하고 나머지 사진을 화면 순서대로 추가합니다.</p><p role="status">현재 페이지에서 선택한 사진 {gallery.length}장</p><div className="dm-gallery-actions"><button type="button" className="button" disabled={!canSelectAll} onClick={selectAllGallery}>현재 페이지 사진 모두 선택</button><button type="button" className="button" disabled={!canInsertGallery} onClick={insertGallery}>선택한 사진을 갤러리로 넣기</button><button type="button" className="button" disabled={!selected.length} onClick={clearGallerySelection}>갤러리 선택 전체 해제</button></div></div>}
      {currentResult.total>20 && <nav aria-label="사진 목록 페이지"><button type="button" className="button" disabled={page===1} onClick={()=>setPage(n=>n-1)}>이전 사진</button><span>{page} / {Math.ceil(currentResult.total/20)}</span><button type="button" className="button" disabled={!currentResult.hasMore} onClick={()=>setPage(n=>n+1)}>다음 사진</button></nav>}</>}
    </section>}
  </div>;
}
/** Owner changes discard old private thumbnails and selection immediately. */
export function DocumentMedia(props:Props){return <OwnerDocumentMedia key={props.resource+':'+props.id} {...props}/>;}
