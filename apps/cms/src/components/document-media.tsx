'use client';
import { useEffect, useId, useRef, useState } from 'react';
import type { CmsMediaIdentity } from '@/contracts/media';
import type { CmsMediaLibraryPage, CmsMediaLibraryItem } from '@/contracts/media-library';
import { normalizeEditorMediaUrl } from '@/lib/cms-editor-media-url';
import { cmsPhotoAttrsFromAsset } from '@/lib/editor/cms-photo';
import './document-media.css';
const ERRORS:Record<string,string>={AUTH_REQUIRED:'로그인이 필요합니다.',FORBIDDEN:'사진을 볼 권한이 없습니다.',NOT_FOUND:'사진을 찾을 수 없습니다.'};
const LIBRARY_ERROR='사진을 불러올 수 없습니다. 다시 시도해 주세요.';
const LIBRARY_TIMEOUT='사진 목록을 불러오는 시간이 초과되었습니다. 다시 시도해 주세요.';
/** Fixed owner/page GET: a stalled fetch or body must not leave the picker waiting forever. */
async function libraryPage(resource:string,id:string,page:number,incoming:AbortSignal):Promise<CmsMediaLibraryPage>{
  const limit=2*1024*1024,controller=new AbortController(),canceled=new WeakSet<object>();
  let response:Response|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,closed=false,timedOut=false;
  let interrupt!:(error:Error)=>void;
  const interrupted=new Promise<never>((_,reject)=>{interrupt=reject;});void interrupted.catch(()=>{});
  const cancel=(body:ReadableStream<Uint8Array>|null)=>{if(!body||canceled.has(body))return;canceled.add(body);try{void Promise.resolve(body.cancel()).catch(()=>{});}catch{}};
  const abort=()=>{controller.abort();interrupt(new Error(timedOut?LIBRARY_TIMEOUT:LIBRARY_ERROR));};
  incoming.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(()=>{timedOut=true;abort();},15000);if(incoming.aborted)abort();
  const current=()=>{if(controller.signal.aborted)throw new Error(timedOut?LIBRARY_TIMEOUT:LIBRARY_ERROR);};
  try{
    current();
    const fetching=Promise.resolve(fetch('/api/cms/media-library?'+new URLSearchParams({resource,id,page:String(page),perPage:'20'}),{cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal}));
    void fetching.then(value=>{if(closed||controller.signal.aborted)cancel(value.body);},()=>{});
    response=await Promise.race([fetching,interrupted]);current();
    if(response.redirected)throw new Error(LIBRARY_ERROR);
    if(response.status!==200)throw new Error(response.status===401?ERRORS.AUTH_REQUIRED:response.status===403?ERRORS.FORBIDDEN:response.status===404?ERRORS.NOT_FOUND:LIBRARY_ERROR);
    if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('Content-Type')??'')||!response.body)throw new Error(LIBRARY_ERROR);
    const encoding=response.headers.get('Content-Encoding')?.trim().toLowerCase();
    if(encoding!==undefined&&!['identity','gzip','br','deflate'].includes(encoding))throw new Error(LIBRARY_ERROR);
    const compressed=encoding!==undefined&&encoding!=='identity',length=response.headers.get('Content-Length');
    if(length!==null&&(!/^(0|[1-9][0-9]*)$/.test(length)||Number(length)>limit))throw new Error(LIBRARY_ERROR);
    reader=response.body.getReader();const chunks:Uint8Array[]=[];let size=0;
    for(;;){const part=await Promise.race([reader.read(),interrupted]);current();if(part.done)break;
      if(Object.prototype.toString.call(part.value)!=='[object Uint8Array]'||size+part.value.byteLength>limit)throw new Error(LIBRARY_ERROR);
      size+=part.value.byteLength;chunks.push(part.value.slice());}
    if(size===0||!compressed&&length!==null&&size!==Number(length))throw new Error(LIBRARY_ERROR);
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    if(bytes[0]===239&&bytes[1]===187&&bytes[2]===191)throw new Error(LIBRARY_ERROR);
    const data:CmsMediaLibraryPage=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));current();return data;
  }catch(error){throw new Error(error instanceof Error&&[LIBRARY_TIMEOUT,...Object.values(ERRORS)].includes(error.message)?error.message:LIBRARY_ERROR);}
  finally{closed=true;clearTimeout(timer);incoming.removeEventListener('abort',abort);controller.abort();
    if(reader){if(response?.body)canceled.add(response.body);try{void Promise.resolve(reader.cancel()).catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
    else if(response)cancel(response.body);}
}
function thumbnailUrl(identity:CmsMediaIdentity,resource:string,id:string):string|null {
  if(!identity || identity.resource!==resource || identity.id!==id)return null;
  return normalizeEditorMediaUrl('/api/cms/media?'+new URLSearchParams({resource:identity.resource,id:identity.id,
    attachment:String(identity.attachment),uuid:identity.uuid,version:String(identity.version),sha:identity.sha,variant:identity.variant}));
}
type Props={resource:string;id:string;enabled?:boolean;insertLabel?:string;onInsert?:(asset:CmsMediaLibraryItem,token:string)=>void;onFeatured?:(asset:CmsMediaLibraryItem,token:string)=>void;onInsertGallery?:(assets:CmsMediaLibraryItem[],token:string)=>void};
function previewSource(item:CmsMediaLibraryItem,resource:string,id:string):string|null {
  try {
    if(!Number.isSafeInteger(item.id)||item.id<1||!Number.isSafeInteger(item.width)||item.width<1||item.width>960||!Number.isSafeInteger(item.height)||item.height<1||item.height>16384||item.width*item.height>40000000
      ||typeof item.alt!=='string'||!item.alt.isWellFormed()||item.alt.length>2000||typeof item.caption!=='string'||!item.caption.isWellFormed()||item.caption.length>4000
      ||item.image.variant!=='detail_960'||item.thumbnail.variant!=='card_320'||item.image.attachment!==item.id||item.thumbnail.attachment!==item.id||item.image.uuid!==item.thumbnail.uuid||item.image.version!==item.thumbnail.version)return null;
    return thumbnailUrl(item.thumbnail,resource,id)?thumbnailUrl(item.image,resource,id):null;
  }catch{return null;}
}
function PreviewImage({item,src,current,onRetry}:{item:CmsMediaLibraryItem;src:string;current:()=>boolean;onRetry:()=>void}) {
  const image=useRef<HTMLImageElement>(null),mounted=useRef(false),phase=useRef<'loading'|'ready'|'error'>('loading'),generation=useRef(0),controller=useRef<AbortController|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const [status,setStatus]=useState<'loading'|'ready'|'error'>('loading');
  const stopTimer=()=>{if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}};
  const matches=(node:HTMLImageElement)=>mounted.current&&current()&&image.current===node&&node.isConnected&&node.getAttribute('src')===src;
  const fail=()=>{if(!mounted.current||!current()||phase.current!=='loading')return;generation.current++;phase.current='error';stopTimer();controller.current?.abort();image.current?.removeAttribute('src');setStatus('error');};
  useEffect(()=>{
    mounted.current=true;phase.current='loading';controller.current=new AbortController();setStatus('loading');
    const node=image.current;if(node&&node.getAttribute('src')!==src)node.setAttribute('src',src);
    timer.current=setTimeout(fail,5000);
    return()=>{mounted.current=false;generation.current++;stopTimer();controller.current?.abort();node?.removeAttribute('src');};
  },[]);
  const load=async(node:HTMLImageElement)=>{
    if(!matches(node)||phase.current!=='loading')return;const own=++generation.current,signal=controller.current!.signal;
    let onAbort:(()=>void)|undefined;
    try {
      if(typeof node.decode!=='function')throw new Error();
      const aborted=new Promise<never>((_,reject)=>{onAbort=()=>reject(new Error());signal.addEventListener('abort',onAbort,{once:true});if(signal.aborted)onAbort();});
      await Promise.race([node.decode(),aborted]);
      if(!matches(node)||signal.aborted||generation.current!==own||phase.current!=='loading')return;
      if(node.naturalWidth!==item.width||node.naturalHeight!==item.height)throw new Error();
      phase.current='ready';stopTimer();setStatus('ready');
    }catch{if(matches(node)&&generation.current===own&&!signal.aborted)fail();}
    finally{if(onAbort)signal.removeEventListener('abort',onAbort);}
  };
  return <>{status==='loading'&&<p role="status">사진을 불러오는 중…</p>}{status==='error'?<><p role="alert">사진을 불러올 수 없습니다. 다시 시도해 주세요.</p><button type="button" className="button" onClick={onRetry}>사진 다시 불러오기</button></>:<img ref={image} className={status==='ready'?'dm-preview-image':'dm-preview-image dm-preview-image--loading'} src={src} alt={item.alt} width={item.width} height={item.height} decoding="async" onLoad={event=>void load(event.currentTarget)} onError={()=>fail()}/>}</>;
}
function SavedPhotoPreview({item,src,trigger,current,interactable,onClose}:{item:CmsMediaLibraryItem;src:string;trigger:HTMLElement;current:()=>boolean;interactable:()=>boolean;onClose:()=>void}) {
  const title=useId(),dialog=useRef<HTMLDialogElement>(null),close=useRef<HTMLButtonElement>(null);const [attempt,setAttempt]=useState(0);
  useEffect(()=>{const node=dialog.current;if(node){if(typeof node.showModal==='function')node.showModal();else node.setAttribute('open','');}if(interactable())close.current?.focus();return()=>{if(node?.open&&typeof node.close==='function')node.close();if(current()&&interactable()&&trigger.isConnected&&!trigger.closest('[inert], [aria-disabled="true"]'))trigger.focus();};},[]);
  const dismiss=()=>{if(current()&&interactable())onClose();};
  return <dialog ref={dialog} className="dm-preview" aria-modal="true" aria-labelledby={title} onCancel={event=>{event.preventDefault();dismiss();}} onKeyDown={event=>{if(event.key==='Escape'&&!event.nativeEvent.isComposing&&event.keyCode!==229){event.preventDefault();dismiss();}}}>
    <div className="dm-preview-heading"><h3 id={title}>저장된 사진 크게 보기</h3><button ref={close} type="button" className="button" onClick={dismiss}>사진 닫기</button></div>
    <figure><PreviewImage key={attempt} item={item} src={src} current={current} onRetry={()=>{if(current()&&interactable())setAttempt(value=>value+1);}}/>{item.caption!==''&&<figcaption>{item.caption}</figcaption>}</figure>
    <p className="dm-preview-size">사진 크기 {item.width} × {item.height}</p>
  </dialog>;
}
function selectable(item:CmsMediaLibraryItem,resource:string,id:string):boolean {
  try{cmsPhotoAttrsFromAsset(item,{resource,id});return true;}catch{return false;}
}
function SavedThumbnail({src,alt,attachment,current,interactable,onRecoveredFocus}:{src:string;alt:string;attachment:number;current:()=>boolean;interactable:()=>boolean;onRecoveredFocus:()=>void}) {
  const image=useRef<HTMLImageElement>(null),retryButton=useRef<HTMLButtonElement>(null),mounted=useRef(false),generation=useRef(0),phase=useRef<'initial'|'loading'|'ready'|'error'>('initial');
  const controller=useRef<AbortController|null>(null),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const [status,setStatus]=useState<'initial'|'loading'|'ready'|'error'>('initial'),[attempt,setAttempt]=useState(0);
  const stop=()=>{if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}controller.current?.abort();};
  const matches=(node:HTMLImageElement)=>mounted.current&&current()&&image.current===node&&node.isConnected&&node.getAttribute('src')===src;
  const fail=()=>{
    if(!mounted.current||!current()||(phase.current!=='initial'&&phase.current!=='loading'))return;
    generation.current++;phase.current='error';stop();image.current?.removeAttribute('src');setStatus('error');
  };
  useEffect(()=>{
    mounted.current=true;phase.current=attempt?'loading':'initial';controller.current=new AbortController();
    const node=image.current;if(node&&node.getAttribute('src')!==src)node.setAttribute('src',src);
    // Initial offscreen lazy images have no retry deadline. Explicit recovery does.
    if(attempt)timer.current=setTimeout(fail,5000);
    return()=>{mounted.current=false;generation.current++;stop();node?.removeAttribute('src');};
  },[attempt]);
  const retry=()=>{
    if(!mounted.current||!current()||!interactable()||phase.current!=='error')return;
    generation.current++;phase.current='loading';setStatus('loading');setAttempt(value=>value+1);
  };
  const load=async(node:HTMLImageElement)=>{
    if(!matches(node)||phase.current!=='loading')return;
    const own=++generation.current,signal=controller.current!.signal;let onAbort:(()=>void)|undefined;
    try{
      if(typeof node.decode!=='function')throw new Error();
      const aborted=new Promise<never>((_,reject)=>{onAbort=()=>reject(new Error());signal.addEventListener('abort',onAbort,{once:true});if(signal.aborted)onAbort();});
      await Promise.race([node.decode(),aborted]);
      if(!matches(node)||signal.aborted||generation.current!==own||phase.current!=='loading')return;
      if(!Number.isSafeInteger(node.naturalWidth)||node.naturalWidth<1||node.naturalWidth>320||node.naturalHeight!==node.naturalWidth)throw new Error();
      const restoreFocus=document.activeElement===retryButton.current&&interactable();
      phase.current='ready';stop();setStatus('ready');if(restoreFocus)onRecoveredFocus();
    }catch{if(matches(node)&&generation.current===own&&!signal.aborted)fail();}
    finally{if(onAbort)signal.removeEventListener('abort',onAbort);}
  };
  return <>{status==='error'?<p>사진을 확인할 수 없습니다.</p>:<img key={attempt} ref={image} src={src} alt={alt} loading={attempt?'eager':'lazy'} decoding="async" className={status==='loading'?'dm-thumbnail-loading':undefined} onLoad={event=>void load(event.currentTarget)} onError={event=>{if(matches(event.currentTarget))fail();}}/>}
    {status==='loading'&&<p role="status" className="dm-thumbnail-status">썸네일을 다시 불러오는 중…</p>}
    {(status==='error'||status==='loading')&&<button ref={retryButton} type="button" className="button dm-thumbnail-retry" disabled={status==='loading'} onClick={retry}>사진 {attachment} 썸네일 다시 불러오기</button>}
  </>;
}
function SavedPhoto({item,resource,id,enabled,insertLabel='본문에 넣기',onInsert,onFeatured,onInsertGallery,checked,selectionOrder,onCheck,onPreview,current,interactable}:Props&{item:CmsMediaLibraryItem;checked:boolean;selectionOrder:number;onCheck:(checked:boolean)=>void;onPreview:(trigger:HTMLElement)=>void;current:()=>boolean;interactable:()=>boolean}) {
  const selectionDescription=useId(),previewButton=useRef<HTMLButtonElement>(null),figure=useRef<HTMLElement>(null);
  const src=item.thumbnail.variant==='card_320'?thumbnailUrl(item.thumbnail,resource,id):null;
  return <li data-media-attachment={item.id} aria-label={'사진 '+item.id}><figure ref={figure} tabIndex={-1}>{src?<SavedThumbnail src={src} alt={item.alt || '저장된 사진'} attachment={item.id} current={current} interactable={interactable} onRecoveredFocus={()=>{if(current()&&interactable())(previewButton.current??figure.current)?.focus();}}/>:<p>사진을 확인할 수 없습니다.</p>}
    <figcaption>{item.caption || item.alt || '설명 없는 사진'}</figcaption></figure>
    {previewSource(item,resource,id)&&<button ref={previewButton} type="button" className="button dm-preview-open" onClick={event=>onPreview(event.currentTarget)}>사진 {item.id} 크게 보기</button>}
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
  const [preview,setPreview]=useState<{item:CmsMediaLibraryItem;result:CmsMediaLibraryPage;enabled:boolean;epoch:number;trigger:HTMLElement}|null>(null);
  const composing=useRef(false),mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{if(!enabled||!onInsertGallery)setSelected([]);},[enabled,onInsertGallery]);
  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();setBusy(true);setError(null);setResult(null);setSelected([]);
    const load=async()=>{
      try {
        const data=await libraryPage(resource,id,page,controller.signal);
        if(data.resource!==resource || data.id!==id || data.page!==page || data.perPage!==20 || !Array.isArray(data.items) || data.items.length>20 || data.items.some(item=>!item||!Number.isSafeInteger(item.id)||item.id<1) || new Set(data.items.map(item=>item.id)).size!==data.items.length)throw new Error('사진을 불러올 수 없습니다. 다시 시도해 주세요.');
        if(!controller.signal.aborted)setResult(data);
      }catch(e){if(!controller.signal.aborted)setError(e instanceof Error && [LIBRARY_TIMEOUT,...Object.values(ERRORS)].includes(e.message)?e.message:LIBRARY_ERROR);}
      finally{if(!controller.signal.aborted)setBusy(false);}
    };
    void load();return()=>controller.abort();
  },[open,resource,id,page,retry]);
  const currentResult=result&&!busy&&!error&&result.resource===resource&&result.id===id&&result.page===page?result:null;
  const live=useRef({currentResult,enabled,open,epoch:0});const previous=live.current;
  live.current={currentResult,enabled,open,epoch:previous.currentResult!==currentResult||previous.enabled!==enabled||previous.open!==open?previous.epoch+1:previous.epoch};
  useEffect(()=>{setPreview(null);},[currentResult,enabled,open]);
  const interactable=()=>mounted.current&&!composing.current&&sectionRef.current?.isConnected===true&&!sectionRef.current.closest('[inert], [aria-disabled="true"]');
  const currentPreview=preview&&open&&preview.epoch===live.current.epoch&&currentResult===preview.result&&enabled===preview.enabled&&currentResult?.items.includes(preview.item)&&previewSource(preview.item,resource,id)?preview:null;
  const previewCurrent=()=>mounted.current&&preview!==null&&live.current.open&&live.current.epoch===preview.epoch&&live.current.currentResult===preview.result&&live.current.enabled===preview.enabled&&live.current.currentResult?.items.includes(preview.item)===true;
  const resultEpoch=live.current.epoch;
  const itemCurrent=(item:CmsMediaLibraryItem)=>mounted.current&&live.current.open&&live.current.epoch===resultEpoch&&live.current.currentResult===currentResult&&live.current.currentResult?.items.includes(item)===true;
  const showPreview=(item:CmsMediaLibraryItem,trigger:HTMLElement)=>{if(!interactable()||!currentResult||live.current.currentResult!==currentResult||!currentResult.items.includes(item)||!previewSource(item,resource,id))return;setPreview({item,result:currentResult,enabled,epoch:live.current.epoch,trigger});};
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
  return <div className="dm" onCompositionStartCapture={()=>{composing.current=true;}} onCompositionEndCapture={()=>{composing.current=false;}}>
    <button ref={toggleRef} type="button" className="button" aria-expanded={open} aria-controls={region} onClick={()=>{setOpen(!open);setPage(1);setResult(null);setSelected([]);}}>사진 목록</button>
    {open && <section ref={sectionRef} id={region} aria-label="저장된 사진">
      <h2>현재 글에 저장된 사진</h2>
      {busy && <p role="status"><span className="dm-spinner" aria-hidden="true"/>사진을 불러오고 있습니다.</p>}
      {error && <><p role="alert">{error}</p><button type="button" className="button" onClick={()=>setRetry(n=>n+1)}>다시 시도</button></>}
      {currentResult && <>{currentResult.items.length?<ul className="dm-grid">{currentResult.items.map(item=><SavedPhoto key={item.id+':'+resultEpoch} item={item} resource={resource} id={id} enabled={enabled} insertLabel={insertLabel} onInsert={onInsert} onFeatured={onFeatured} onInsertGallery={onInsertGallery} checked={selected.includes(item.id)} selectionOrder={selected.indexOf(item.id)+1} onCheck={checked=>select(item,checked)} onPreview={trigger=>showPreview(item,trigger)} current={()=>itemCurrent(item)} interactable={interactable}/>)}</ul>:<div className="dm-empty"><p>{page===1?'저장된 사진이 없습니다.':'이 페이지에 저장된 사진이 없습니다.'}</p>{page>1&&<button type="button" className="button" onClick={recoverFirstPage}>첫 사진 페이지로</button>}</div>}
      {enabled && onInsertGallery && <div className="dm-gallery-selection"><p className="dm-gallery-guide">현재 페이지에서 선택한 순서대로 갤러리에 넣습니다. (2~20장)</p><p className="dm-gallery-guide">모두 선택은 먼저 고른 순서를 유지하고 나머지 사진을 화면 순서대로 추가합니다.</p><p role="status">현재 페이지에서 선택한 사진 {gallery.length}장</p><div className="dm-gallery-actions"><button type="button" className="button" disabled={!canSelectAll} onClick={selectAllGallery}>현재 페이지 사진 모두 선택</button><button type="button" className="button" disabled={!canInsertGallery} onClick={insertGallery}>선택한 사진을 갤러리로 넣기</button><button type="button" className="button" disabled={!selected.length} onClick={clearGallerySelection}>갤러리 선택 전체 해제</button></div></div>}
      {currentResult.total>20 && <nav aria-label="사진 목록 페이지"><button type="button" className="button" disabled={page===1} onClick={()=>setPage(n=>n-1)}>이전 사진</button><span>{page} / {Math.ceil(currentResult.total/20)}</span><button type="button" className="button" disabled={!currentResult.hasMore} onClick={()=>setPage(n=>n+1)}>다음 사진</button></nav>}</>}
    </section>}
    {currentPreview&&<SavedPhotoPreview key={JSON.stringify(currentPreview.item.image)} item={currentPreview.item} src={previewSource(currentPreview.item,resource,id)!} trigger={currentPreview.trigger} current={previewCurrent} interactable={interactable} onClose={()=>setPreview(null)}/>}
  </div>;
}
/** Owner changes discard old private thumbnails and selection immediately. */
export function DocumentMedia(props:Props){return <OwnerDocumentMedia key={props.resource+':'+props.id} {...props}/>;}
