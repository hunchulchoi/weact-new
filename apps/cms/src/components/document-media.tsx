'use client';
import { useEffect, useId, useState } from 'react';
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
function SavedPhoto({item,resource,id,enabled,insertLabel='본문에 넣기',onInsert,onFeatured,onInsertGallery,checked,onCheck}:Props&{item:CmsMediaLibraryItem;checked:boolean;onCheck:(checked:boolean)=>void}) {
  const [failed,setFailed]=useState(false);
  const src=item.thumbnail.variant==='card_320'?thumbnailUrl(item.thumbnail,resource,id):null;
  return <li data-media-attachment={item.id} aria-label={'사진 '+item.id}><figure>{src && !failed?<img src={src} alt={item.alt || '저장된 사진'} loading="lazy" onError={()=>setFailed(true)}/>:<p>사진을 확인할 수 없습니다.</p>}
    <figcaption>{item.caption || item.alt || '설명 없는 사진'}</figcaption></figure>
    {enabled && selectable(item,resource,id) && <div className="dm-choices">
      {onInsert && <button type="button" className="button" onClick={()=>onInsert(item,crypto.randomUUID())}>{insertLabel}</button>}
      {onFeatured && <button type="button" className="button" onClick={()=>onFeatured(item,crypto.randomUUID())}>대표 사진으로 선택</button>}
      {onInsertGallery && <label><input type="checkbox" aria-label={(item.caption || item.alt || '사진 '+item.id)+' 갤러리 선택'} checked={checked} onChange={e=>onCheck(e.target.checked)}/>갤러리 선택</label>}
    </div>}</li>;
}
function OwnerDocumentMedia({resource,id,enabled=false,insertLabel,onInsert,onFeatured,onInsertGallery}:Props) {
  const region=useId();const [open,setOpen]=useState(false);const [page,setPage]=useState(1);const [retry,setRetry]=useState(0);
  const [result,setResult]=useState<CmsMediaLibraryPage|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState<string|null>(null);
  const [selected,setSelected]=useState<number[]>([]);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();setBusy(true);setError(null);setResult(null);setSelected([]);
    const load=async()=>{
      try {
        const response=await fetch('/api/cms/media-library?'+new URLSearchParams({resource,id,page:String(page),perPage:'20'}),{cache:'no-store',credentials:'same-origin',signal:controller.signal});
        if(!response.ok){const data=await response.json().catch(()=>null);throw new Error(ERRORS[data?.error?.code]??'사진을 불러올 수 없습니다. 다시 시도해 주세요.');}
        const data:CmsMediaLibraryPage=await response.json();
        if(data.resource!==resource || data.id!==id || data.page!==page || data.perPage!==20 || !Array.isArray(data.items) || data.items.length>20)throw new Error('사진을 불러올 수 없습니다. 다시 시도해 주세요.');
        if(!controller.signal.aborted)setResult(data);
      }catch(e){if(!controller.signal.aborted)setError(e instanceof Error && Object.values(ERRORS).includes(e.message)?e.message:'사진을 불러올 수 없습니다. 다시 시도해 주세요.');}
      finally{if(!controller.signal.aborted)setBusy(false);}
    };
    void load();return()=>controller.abort();
  },[open,resource,id,page,retry]);
  const gallery=(result?.items??[]).filter(item=>selected.includes(item.id)&&selectable(item,resource,id));
  return <div className="dm">
    <button type="button" className="button" aria-expanded={open} aria-controls={region} onClick={()=>{setOpen(!open);setPage(1);setResult(null);}}>사진 목록</button>
    {open && <section id={region} aria-label="저장된 사진">
      <h2>현재 글에 저장된 사진</h2>
      {busy && <p role="status"><span className="dm-spinner" aria-hidden="true"/>사진을 불러오고 있습니다.</p>}
      {error && <><p role="alert">{error}</p><button type="button" className="button" onClick={()=>setRetry(n=>n+1)}>다시 시도</button></>}
      {result && <>{result.items.length?<ul className="dm-grid">{result.items.map(item=><SavedPhoto key={item.id} item={item} resource={resource} id={id} enabled={enabled} insertLabel={insertLabel} onInsert={onInsert} onFeatured={onFeatured} onInsertGallery={onInsertGallery} checked={selected.includes(item.id)} onCheck={checked=>setSelected(rows=>checked?[...rows,item.id]:rows.filter(id=>id!==item.id))}/>)}</ul>:<p>저장된 사진이 없습니다.</p>}
      {enabled && onInsertGallery && <button type="button" className="button" disabled={gallery.length<2 || gallery.length>20} onClick={()=>onInsertGallery(gallery,crypto.randomUUID())}>선택한 사진을 갤러리로 넣기</button>}
      {result.total>20 && <nav aria-label="사진 목록 페이지"><button type="button" className="button" disabled={page===1} onClick={()=>setPage(n=>n-1)}>이전 사진</button><span>{page} / {Math.ceil(result.total/20)}</span><button type="button" className="button" disabled={!result.hasMore} onClick={()=>setPage(n=>n+1)}>다음 사진</button></nav>}</>}
    </section>}
  </div>;
}
/** Owner changes discard old private thumbnails and selection immediately. */
export function DocumentMedia(props:Props){return <OwnerDocumentMedia key={props.resource+':'+props.id} {...props}/>;}
