'use client';
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import type { CmsMediaIdentity } from '@/contracts/media';
import type { CmsMediaLibraryItem } from '@/contracts/media-library';
import type {CmsMediaSelectionReceipt} from '@/contracts/media-selection-receipt';
import type { CmsMediaUploadQuery, CmsMediaUploadResult } from '@/contracts/media-upload';
import { normalizeEditorMediaUrl } from '@/lib/cms-editor-media-url';
import {PendingUploadTimeout,requestPendingMediaUpload} from '@/lib/pending-media-upload-request';
import './document-media.css';

type Props = {onBusyChange?:(busy:boolean)=>void;resource:string;id:string;version:string;enabled:boolean;onInsert?:(asset:CmsMediaLibraryItem,token:string,receipt?:CmsMediaSelectionReceipt)=>void;insertedTokens?:readonly string[];onFeatured?:(asset:CmsMediaLibraryItem,token:string,receipt?:CmsMediaSelectionReceipt)=>void;onInsertGallery?:(assets:CmsMediaLibraryItem[],token:string,sourceTokens?:string[],receipts?:CmsMediaSelectionReceipt[])=>void};
export type PendingMediaUploadPicker={open:(owner:{resource:string;id:string;version:string;mode:'photo'|'gallery'},allowed:()=>boolean)=>boolean};
type PickerProps=Props & {pickerRef?:Ref<PendingMediaUploadPicker>};
type State = 'pending' | 'uploading' | 'success' | 'failure' | 'canceled' | 'blocked';
type Job = {file:File;query:CmsMediaUploadQuery;state:State;valid:boolean;error:string|null;result:CmsMediaUploadResult|null};
const RESOURCES = new Set(['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report']);
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const GENERIC = '사진을 업로드하지 못했습니다. 같은 사진으로 다시 시도해 주세요.';
const INVALID_FILE = 'JPEG, PNG, WebP 사진을 12바이트 이상 20MiB 이하로 선택해 주세요.';
const EXPIRED = '임시 사진의 유효기간이 지났습니다. 사진을 다시 선택해 주세요.';
function expired(job:Job):boolean {return job.state==='success' && !!job.result && job.result.expiresAt<=Date.now();}
const ERRORS:Record<string,string> = {
  AUTH_REQUIRED:'로그인이 필요합니다.',FORBIDDEN:'사진을 업로드할 권한이 없습니다.',NOT_FOUND:'글을 찾을 수 없습니다.',
  CONFLICT:'글이 다른 곳에서 수정되었습니다. 새로 열어 다시 확인해 주세요.',
  INVALID_REQUEST:'사진 파일과 요청 형식을 확인해 주세요.',UNSUPPORTED_CONTENT:'지원하지 않는 사진입니다.',WRITE_DISABLED:'사진 업로드 연결을 준비 중입니다.',
};
class SafeUploadError extends Error {}
class UploadAuthorityLoss extends Error {constructor(readonly status:401|403){super(status===401?ERRORS.AUTH_REQUIRED:ERRORS.FORBIDDEN);}}
function record(value:unknown):Record<string,unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
  return value as Record<string,unknown>;
}
function validOwner(resource:string,id:string,version:string):boolean {
  return RESOURCES.has(resource) && /^wp:[1-9][0-9]*$/.test(id) && Number.isSafeInteger(Number(id.slice(3)))
    && /^sha256:[0-9a-f]{64}$/.test(version);
}
function text(value:unknown,maximum:number):string {
  if (typeof value !== 'string' || value.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)) throw new Error();
  return value;
}
function mediaUrl(identity:CmsMediaIdentity):string|null {
  return normalizeEditorMediaUrl('/api/cms/media?' + new URLSearchParams({resource:identity.resource,id:identity.id,
    attachment:String(identity.attachment),uuid:identity.uuid,version:String(identity.version),sha:identity.sha,variant:identity.variant}));
}
function media(value:unknown,query:CmsMediaUploadQuery,attachment:number,variant:'card_320'|'detail_960'):CmsMediaIdentity {
  const row = record(value);
  if (row.resource !== query.resource || row.id !== query.id || row.attachment !== attachment || row.variant !== variant
    || !Number.isSafeInteger(row.version) || (row.version as number) < 1 || typeof row.uuid !== 'string' || typeof row.sha !== 'string') throw new Error();
  const identity:CmsMediaIdentity = {resource:query.resource,id:query.id,attachment,uuid:row.uuid,version:row.version as number,sha:row.sha,variant};
  if (!mediaUrl(identity)) throw new Error();
  return identity;
}
function resultValue(value:unknown,query:CmsMediaUploadQuery):CmsMediaUploadResult {
  const row = record(value);
  if (row.resource !== query.resource || row.id !== query.id || row.mutationId !== query.mutationId || row.pending !== true
    || !Number.isSafeInteger(row.expiresAt) || (row.expiresAt as number) <= Date.now() || (row.expiresAt as number) > Date.now()+30*60000) throw new Error();
  const item = record(row.asset);
  if (!Number.isSafeInteger(item.id) || (item.id as number) < 1 || !Number.isSafeInteger(item.width) || (item.width as number) < 1
    || (item.width as number) > 960 || !Number.isSafeInteger(item.height) || (item.height as number) < 1 || (item.height as number) > 16384) throw new Error();
  const id = item.id as number;
  const thumbnail = media(item.thumbnail,query,id,'card_320');
  const image = media(item.image,query,id,'detail_960');
  if (thumbnail.uuid !== image.uuid || thumbnail.version !== image.version) throw new Error();
  const asset:CmsMediaLibraryItem = {id,alt:text(item.alt,2000),caption:text(item.caption,4000),width:item.width as number,
    height:item.height as number,thumbnail,image};
  return {resource:query.resource,id:query.id,mutationId:query.mutationId,expiresAt:row.expiresAt as number,pending:true,asset};
}
function UploadedPhoto({result}:{result:CmsMediaUploadResult}) {
  const [failed,setFailed] = useState(false);
  const src = mediaUrl(result.asset.thumbnail);
  return <figure>{src && !failed ? <img src={src} alt={result.asset.alt || '임시 보관 사진'} loading="lazy" onError={()=>setFailed(true)}/>
    : <p>사진을 확인할 수 없습니다.</p>}<figcaption>{result.asset.caption || result.asset.alt || '설명 없는 사진'}</figcaption></figure>;
}

function OwnerUploads({resource,id,version,enabled,onInsert,insertedTokens=[],onFeatured,onInsertGallery,onBusyChange,pickerRef}:PickerProps) {
  const [jobs,setJobs] = useState<Job[]>([]);
  const [authorityLoss,setAuthorityLoss]=useState<401|403|null>(null);
  const denied=useRef(false);
  const [selected,setSelected] = useState<string[]>([]);
  const [notice,setNotice] = useState<string|null>(null);
  const [expiryClock,setExpiryClock] = useState(()=>Date.now());
  const composing=useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const mounted = useRef(true);
  const inFlight=useRef(0),busyListener=useRef(onBusyChange);busyListener.current=onBusyChange;
  const active = useRef<{id:string;controller:AbortController}|null>(null);
  const canUpload = enabled === true && authorityLoss===null && validOwner(resource,id,version);
  const discardState=useRef({canUpload,jobs});discardState.current={canUpload,jobs};
  const pickerOwner=useRef({resource,id,version,canUpload});pickerOwner.current={resource,id,version,canUpload};
  const pickerRequest=useRef<{version:string;allowed:()=>boolean}|null>(null);
  useImperativeHandle(pickerRef,()=>({open:(owner,allowed)=>{
    const current=pickerOwner.current,element=input.current;
    if(!mounted.current || denied.current || !current.canUpload || inFlight.current>0 || !element?.isConnected || element.disabled || element.closest('[inert]') || owner.resource!==current.resource || owner.id!==current.id || owner.version!==current.version || !['photo','gallery'].includes(owner.mode) || !allowed())return false;
    pickerRequest.current={version:current.version,allowed};element.multiple=owner.mode==='gallery';element.click();return true;
  }}),[]);
  useEffect(()=>{
    mounted.current=true;busyListener.current?.(inFlight.current>0);
    return ()=>{mounted.current=false;active.current?.controller.abort();active.current=null;busyListener.current?.(false);};
  },[]);
  useEffect(()=>{
    const now=Date.now(),future=jobs.filter(job=>job.state==='success' && !!job.result && job.result.expiresAt>now).map(job=>job.result!.expiresAt);
    if(!future.length)return;
    const timer=setTimeout(()=>{if(mounted.current)setExpiryClock(Date.now());},Math.min(30*60000,Math.min(...future)-now));
    return()=>clearTimeout(timer);
  },[jobs,expiryClock]);
  function cancel(mutationId:string) {
    if(!mounted.current || denied.current || !pickerOwner.current.canUpload)return;
    const running = active.current;
    if (running?.id === mutationId) {active.current=null;running.controller.abort();}
    setJobs(rows=>rows.map(job=>job.query.mutationId === mutationId ? {...job,state:'canceled',error:null}:job));
  }
  function discard(mutationId:string) {
    const current=discardState.current,job=current.jobs.find(row=>row.query.mutationId===mutationId);
    if(!mounted.current || denied.current || !current.canUpload || active.current?.id===mutationId || !job || (job.state!=='failure' && job.state!=='canceled'))return;
    // Only forget the local failed/canceled job. No remote deletion or new receipt is created.
    setJobs(rows=>rows.filter(row=>row.query.mutationId!==mutationId));
    setSelected(rows=>rows.filter(token=>token!==mutationId));
    setNotice(null);
    picker.current?.focus();
  }
  function discardExpired(mutationId:string) {
    const current=discardState.current,job=current.jobs.find(row=>row.query.mutationId===mutationId);
    if(!mounted.current || denied.current || !current.canUpload || inFlight.current>0 || composing.current || input.current?.closest('[inert], [aria-disabled="true"]') || !job || !expired(job))return;
    // Forget only this completed local queue row; inserted editor nodes and server media are untouched.
    setJobs(rows=>rows.filter(row=>row.query.mutationId!==mutationId));
    setSelected(rows=>rows.filter(token=>token!==mutationId));
    setNotice(null);picker.current?.focus();
  }
  useEffect(()=>{
    if (!canUpload || denied.current) {
      const running=active.current;
      if (running) {active.current=null;running.controller.abort();setJobs(rows=>rows.map(job=>job.query.mutationId===running.id?{...job,state:'canceled',error:null}:job));}
      return;
    }
    if (active.current) return;
    const next=jobs.find(job=>job.state==='pending' && job.valid);
    if (!next) return;
    const running={id:next.query.mutationId,controller:new AbortController()};
    active.current=running;inFlight.current++;busyListener.current?.(true);
    setJobs(rows=>rows.map(job=>job.query.mutationId===running.id?{...job,state:'uploading',error:null}:job));
    const current=()=>mounted.current && active.current===running && !running.controller.signal.aborted;
    void (async()=>{
      try {
        const response=await requestPendingMediaUpload(next.query,next.file,running.controller.signal);
        if (!current()) return;
        if(response.status===401 || response.status===403)throw new UploadAuthorityLoss(response.status);
        if (!response.ok) {
          const data=response.body;
          const error=data && typeof data==='object' && 'error' in data ? data.error : null;
          const code=error && typeof error==='object' && 'code' in error ? error.code : null;
          throw new SafeUploadError(typeof code==='string' && Object.hasOwn(ERRORS,code)?ERRORS[code]:GENERIC);
        }
        const result=resultValue(response.body,next.query);
        if (current()) setJobs(rows=>rows.map(job=>job.query.mutationId===running.id?{...job,state:'success',result,error:null}:job));
      } catch (error) {
        if (current()) {
          if(error instanceof UploadAuthorityLoss){
            denied.current=true;setAuthorityLoss(error.status);setSelected([]);setNotice(null);
            // Keep original Files/query UUIDs locally, revoke every server result and pending transfer.
            setJobs(rows=>rows.map(job=>({...job,result:null,...(job.query.mutationId===running.id?{state:'failure' as const,error:error.message}:job.state==='pending'||job.state==='uploading'||job.state==='success'?{state:'blocked' as const,error:null}:{})})));
          }else setJobs(rows=>rows.map(job=>job.query.mutationId===running.id?{...job,state:'failure',error:error instanceof SafeUploadError?error.message:error instanceof PendingUploadTimeout?'업로드 결과를 확인하지 못했습니다. 서버에서 완료됐을 수 있습니다. 같은 사진으로 다시 시도해 주세요.':GENERIC}:job));
        }
      } finally {
        inFlight.current=Math.max(0,inFlight.current-1);if(mounted.current)busyListener.current?.(inFlight.current>0);
        if (active.current===running) {active.current=null;if(mounted.current)setJobs(rows=>[...rows]);}
      }
    })();
  },[jobs,canUpload]);
  function select(element:HTMLInputElement) {
    const files=Array.from(element.files ?? []);
    element.value='';
    const requested=pickerRequest.current;pickerRequest.current=null;element.multiple=true;
    if(requested && (requested.version!==pickerOwner.current.version || !requested.allowed()))return;
    if (!mounted.current || denied.current || !pickerOwner.current.canUpload || !canUpload || element.closest('[inert], [aria-disabled="true"]') || !files.length) return;
    const available=Math.max(0,20-jobs.length);
    setNotice(files.length>available?'사진은 최대 20장까지 임시 보관할 수 있습니다.':null);
    const selected:Job[]=[];
    try {
      for(const file of files.slice(0,available)) {
        const mutationId=crypto.randomUUID();
        if (!UUID.test(mutationId)) throw new Error();
        const valid=['image/jpeg','image/png','image/webp'].includes(file.type) && Number.isSafeInteger(file.size) && file.size>=12 && file.size<=20*1024*1024;
        selected.push({file,query:{resource,id,version,mutationId},state:valid?'pending':'failure',valid,error:valid?null:INVALID_FILE,result:null});
      }
    } catch {setNotice('사진 업로드 요청을 준비하지 못했습니다. 다시 시도해 주세요.');return;}
    setJobs(rows=>[...rows,...selected].slice(0,20));
  }
  function selectionReceipt(job:Job):CmsMediaSelectionReceipt|undefined|null {
    const current=pickerOwner.current;
    if(!mounted.current || denied.current || !current.canUpload || input.current?.closest('[inert], [aria-disabled="true"]') || job.state!=='success' || !job.result || job.query.id!==current.id || job.query.resource!==current.resource)return null;
    if(expired(job)){setNotice(EXPIRED);return null;}
    // Previously inserted, now saved rows may use the canonical reference, never a new receipt.
    if(job.query.version!==current.version)return undefined;
    try{return {query:{...job.query},result:resultValue(job.result,job.query)};}catch{setNotice(EXPIRED);return null;}
  }
  function retryJob(mutationId:string){
    const current=discardState.current,job=current.jobs.find(row=>row.query.mutationId===mutationId);
    if(!mounted.current || denied.current || !current.canUpload || composing.current || input.current?.closest('[inert], [aria-disabled="true"]') || !job || !job.valid || !['failure','canceled'].includes(job.state))return;
    setJobs(rows=>rows.map(row=>row.query.mutationId===mutationId?{...row,state:'pending',error:null,result:null}:row));
  }
  const galleryJobs=selected.map(token=>jobs.find(job=>job.query.mutationId===token))
    .filter((job):job is Job & {result:CmsMediaUploadResult}=>!!job && job.state==='success' && !!job.result && !expired(job) && job.query.version===version && !insertedTokens.includes(job.query.mutationId));
  const galleryOrder=new Map(galleryJobs.map((job,index)=>[job.query.mutationId,index+1]));
  const canInsertGallery=canUpload && !selected.some(token=>jobs.some(job=>job.query.mutationId===token && expired(job))) && galleryJobs.length>=2 && galleryJobs.length<=20 && new Set(galleryJobs.map(job=>job.result.asset.id)).size===galleryJobs.length;
  return <div className="dm" onCompositionStartCapture={()=>{composing.current=true;}} onCompositionEndCapture={()=>{composing.current=false;}}><section aria-label="임시 사진 업로드">
    <h2>사진 업로드</h2><p>사진은 저장 전 임시 보관됩니다.</p>
    <p>JPEG, PNG, WebP · 사진당 최대 20MiB · 최대 20장</p>
    <button ref={picker} type="button" className="button" disabled={!canUpload} onClick={()=>{pickerRequest.current=null;if(input.current){input.current.multiple=true;input.current.click();}}}>사진 선택</button>
    <input ref={input} type="file" aria-label="사진 파일 선택" accept="image/jpeg,image/png,image/webp" multiple hidden disabled={!canUpload} onChange={event=>select(event.currentTarget)}/>
    {!canUpload && <p>이 글에서 사진을 업로드할 수 없습니다.</p>}
    {authorityLoss!==null && <p role="status">{authorityLoss===401?'로그인이 필요합니다.':'사진을 업로드할 권한이 없습니다.'} 대기 중인 업로드를 멈췄습니다. 권한을 확인하려면 글을 다시 열어 주세요.</p>}
    {notice && <p role="alert">{notice}</p>}
    {jobs.length>0 && <ul className="dm-grid">{jobs.map(job=><li key={job.query.mutationId} aria-label={job.file.name}>
      <p style={{overflowWrap:'anywhere'}}><strong>{job.file.name}</strong></p>
      {job.state==='pending' && <p role="status">업로드 대기</p>}
      {job.state==='uploading' && <p role="status"><span className="dm-spinner" aria-hidden="true"/>업로드 중…</p>}
      {job.state==='success' && job.result && <>
        <p role="status">업로드 완료</p>{expired(job) && <p role="status">{EXPIRED}</p>}<UploadedPhoto result={job.result}/>
        <div className="dm-choices">
          {onInsert && <button type="button" className="button" disabled={!canUpload || expired(job) || insertedTokens.includes(job.query.mutationId) || job.query.version!==version} onClick={()=>{const receipt=selectionReceipt(job);if(receipt && job.query.version===pickerOwner.current.version && !insertedTokens.includes(job.query.mutationId))onInsert(job.result!.asset,job.query.mutationId,receipt);}}>{insertedTokens.includes(job.query.mutationId)?'본문에 넣음':'본문에 넣기'}</button>}
          {onFeatured && <button type="button" className="button" disabled={!canUpload || expired(job) || (job.query.version!==version && !insertedTokens.includes(job.query.mutationId))} onClick={()=>{const receipt=selectionReceipt(job);if(receipt!==null && (receipt!==undefined || insertedTokens.includes(job.query.mutationId))){const token=crypto.randomUUID();if(receipt===undefined)onFeatured(job.result!.asset,token);else onFeatured(job.result!.asset,token,receipt);}}}>대표 사진으로 선택</button>}
          {onInsertGallery && <label><input type="checkbox" aria-label={job.file.name+' 갤러리 선택'} aria-describedby={galleryOrder.has(job.query.mutationId)?'upload-gallery-order-'+job.query.mutationId:undefined} checked={selected.includes(job.query.mutationId)} disabled={!canUpload || expired(job) || insertedTokens.includes(job.query.mutationId) || job.query.version!==version} onChange={e=>{
            if(denied.current || !pickerOwner.current.canUpload || !canUpload || expired(job) || job.query.version!==version || insertedTokens.includes(job.query.mutationId) || e.currentTarget.closest('[inert]'))return;
            const checked=e.target.checked;
            setSelected(rows=>checked?rows.includes(job.query.mutationId)?rows:[...rows,job.query.mutationId]:rows.filter(token=>token!==job.query.mutationId));
          }}/><span>갤러리 선택</span>{galleryOrder.has(job.query.mutationId) && <span className="dm-selection-order" id={'upload-gallery-order-'+job.query.mutationId}>선택 순서 {galleryOrder.get(job.query.mutationId)}번</span>}</label>}
        </div>
        {expired(job) && <button type="button" className="button" disabled={!canUpload || inFlight.current>0} onClick={()=>discardExpired(job.query.mutationId)}>업로드 목록에서 제거</button>}
        {(onInsert || onFeatured || onInsertGallery) && !insertedTokens.includes(job.query.mutationId) && job.query.version!==version && <p>글이 저장되어 이 임시 사진은 본문에 넣을 수 없습니다. 사진을 다시 선택해 주세요.</p>}
      </>}
      {job.state==='failure' && job.error && <p role="alert">{job.error}</p>}
      {job.state==='blocked' && <p role="status">권한 확인 전 업로드와 사진 선택을 멈췄습니다.</p>}
      {job.state==='canceled' && <><p role="status">취소됨</p><p>서버에서 완료됐을 수 있습니다. 다시 시도하면 같은 요청을 확인합니다.</p></>}
      {(job.state==='pending' || job.state==='uploading') && <button type="button" className="button" disabled={!canUpload} onClick={()=>cancel(job.query.mutationId)}>취소</button>}
      {(job.state==='failure' || job.state==='canceled') && <button type="button" className="button" disabled={!canUpload || !job.valid} onClick={()=>retryJob(job.query.mutationId)}>다시 시도</button>}
      {(job.state==='failure' || job.state==='canceled') && <button type="button" className="button" disabled={!canUpload} onClick={()=>discard(job.query.mutationId)}>목록에서 제거</button>}
    </li>)}</ul>}
    {onInsertGallery && <div className="dm-gallery-selection"><p>업로드가 완료된 사진을 선택한 순서대로 갤러리에 넣습니다. (2~20장)</p><p role="status">선택한 임시 사진 {galleryJobs.length}장</p><button type="button" className="button" disabled={!canInsertGallery} onClick={event=>{
      if(!canInsertGallery || event.currentTarget.closest('[inert]'))return;
      const receipts=galleryJobs.map(selectionReceipt);if(receipts.some(receipt=>!receipt))return;
      onInsertGallery(galleryJobs.map(job=>job.result.asset),crypto.randomUUID(),galleryJobs.map(job=>job.query.mutationId),receipts as CmsMediaSelectionReceipt[]);
    }}>선택한 사진을 갤러리로 넣기</button></div>}
  </section></div>;
}
/** Owner changes unmount the old queue, abort its request and discard its private local state. */
export function PendingMediaUploads(props:PickerProps) {
  return <OwnerUploads key={`${props.resource}:${props.id}`} {...props}/>;
}
