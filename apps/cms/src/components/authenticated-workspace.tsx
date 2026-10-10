'use client';
import { useEffect, useRef, useState } from 'react';
import type { CmsMediaLibraryItem } from '@/contracts/media-library';
import type { CmsFilters, CmsResource, ContentPage, EditorDocument, EditorSaveInput } from '@/contracts/cms';
import { WorkspaceShell } from './workspace-shell';
import { WorkspacePanel } from './workspace-panel';
import { ContentGrid } from './content-grid';
import { BlogEditor } from './blog-editor';
import { DocumentMedia } from './document-media';
import { PendingMediaUploads } from './PendingMediaUploads';
import { RevisionHistory } from './RevisionHistory';
import type { EditorRestoreInput, RevisionPage } from '@/contracts/cms-revisions';
import { DraftCreateForm } from './DraftCreateForm';
import type { EditorCreateInput } from '@/contracts/cms-create';
import { EditorRequestError } from '@/lib/editor/request-error';
import {requestLinkThumbnail} from '@/lib/link-thumbnail-client';
import type {LinkThumbnailInput} from '@/contracts/link-thumbnail';
import {requestLinkMetadata} from '@/lib/link-metadata-client';
import type {LinkMetadataInput} from '@/contracts/link-metadata';
import { TrashActions } from './TrashActions';
import type { EditorTrashInput } from '@/contracts/cms-trash';
import { VisibilityActions } from './VisibilityActions';
import type { EditorVisibilityInput } from '@/contracts/cms-visibility';
import {LOGOUT_ERROR,navigateAfterLogout,requestLogout} from '@/lib/logout-client';
const CREATE_CATEGORIES=['rescue','animal_updates','press','notice','report'] as const;
function createCategory(resource:CmsResource|undefined):EditorCreateInput['category']|null{
  return resource?.type==='stories' && resource.operations.view && resource.operations.create ? CREATE_CATEGORIES.find(category=>resource.id==='stories.'+category)??null : null;
}
function createdOwner(value:unknown,input:EditorCreateInput):value is EditorDocument{
  if(!value || typeof value!=='object')return false;const doc=value as EditorDocument;
  return doc.resource===input.resource && doc.category===input.category && doc.status==='draft' && doc.source==='wordpress' && typeof doc.sourceId==='number' && Number.isSafeInteger(doc.sourceId) && doc.sourceId>0 && doc.id==='wp:'+doc.sourceId && typeof doc.title==='string' && typeof doc.html==='string' && /^sha256:[a-f0-9]{64}$/.test(doc.version) && doc.operations?.view===true && doc.operations?.edit===true && doc.compatibility?.editable===true && Array.isArray(doc.compatibility.warnings);
}
const ERRORS: Record<string,string> = { AUTH_REQUIRED:'로그인이 필요합니다.', FORBIDDEN:'접근 권한이 없습니다.', NOT_FOUND:'자료를 찾을 수 없습니다.' };
async function read<T>(path:string,signal:AbortSignal):Promise<T> {
  const response=await fetch('/api/cms/'+path,{cache:'no-store',credentials:'same-origin',signal});
  if (!response.ok) { const data=await response.json().catch(()=>null);throw new Error(ERRORS[data?.error?.code] ?? '자료를 불러올 수 없습니다. 다시 시도해 주세요.'); }
  return response.json();
}
export function AuthenticatedWorkspace({actorLabel,resources,initialResourceId,initialPage,initialDocument=null}:{actorLabel:string;resources:CmsResource[];initialResourceId:string|null;initialPage:ContentPage|null;initialDocument?:EditorDocument|null}) {
  const [resourceId,setResourceId]=useState(initialResourceId);
  const [creating,setCreating]=useState<string|null>(null);
  const [filters,setFilters]=useState<CmsFilters>({q:'',status:'all',sort:'modified_desc'});
  const [page,setPage]=useState(1);const [retry,setRetry]=useState(0);
  const documentRef=useRef<EditorDocument|null>(initialDocument),metadataMounted=useRef(false);
  const metadataRequests=useRef(new Set<AbortController>());
  const abortMetadata=()=>{for(const controller of metadataRequests.current)controller.abort();metadataRequests.current.clear();};
  const [result,setResult]=useState(initialPage);const [document,setDocumentState]=useState<EditorDocument|null>(initialDocument);
  const setDocument=(value:EditorDocument|null)=>{abortMetadata();documentRef.current=value;setDocumentState(value);};
  documentRef.current=document;
  const [loading,setLoading]=useState(false);const [error,setError]=useState<string|null>(null);
  const [photoToInsert,setPhotoToInsert]=useState<{token:string;asset:CmsMediaLibraryItem;version:string}|null>(null);
  const [featuredToSelect,setFeaturedToSelect]=useState<{token:string;asset:CmsMediaLibraryItem|null;version:string}|null>(null);
  const [galleryToInsert,setGalleryToInsert]=useState<{token:string;assets:CmsMediaLibraryItem[];version:string;sourceTokens?:string[]}|null>(null);
  const [insertedTokens,setInsertedTokens]=useState<string[]>([]);
  const [dirty,setDirty]=useState(false);const generation=useRef(0);
  const [logoutPending,setLogoutPending]=useState(false),[logoutError,setLogoutError]=useState<string|null>(null),[createBusy,setCreateBusy]=useState(false);
  const loggingOut=useRef(false),creatingDraft=useRef(0),logoutController=useRef<AbortController|null>(null);
  const [history,setHistory]=useState<RevisionPage|null>(null);
  const [saveBusy,setSaveBusy]=useState(false),[restoreBusy,setRestoreBusy]=useState(false),[trashBusy,setTrashBusy]=useState(false),[visibilityBusy,setVisibilityBusy]=useState(false),[uploadBusy,setUploadBusy]=useState(false),[composing,setComposing]=useState(false);
  const saving=useRef(false),restoring=useRef(false),trashing=useRef(false),changingVisibility=useRef(false),uploading=useRef(false),composition=useRef(false);
  const [trashNotice,setTrashNotice]=useState<string|null>(null);
  const [visibilityNotice,setVisibilityNotice]=useState<string|null>(null);
  const [editorEpoch,setEditorEpoch]=useState(0),[restoreNotice,setRestoreNotice]=useState<string|null>(null);
  const [historyBusy,setHistoryBusy]=useState(false);const [historyError,setHistoryError]=useState<string|null>(null);
  const pending=useRef<{hash:string;id:string}|null>(null);
  const first=useRef(true);const active=useRef<AbortController|null>(null);
  const resource=resources.find(r=>r.id===resourceId && r.operations.view);
  const category=createCategory(resource);
  useEffect(()=>{
    if(first.current){first.current=false;return;}
    if(!resourceId)return;
    active.current?.abort();const controller=new AbortController();active.current=controller;
    setLoading(true);setResult(null);setDocument(null);setError(null);
    const params=new URLSearchParams({...filters,resource:resourceId,page:String(page),perPage:'20'});
    read<ContentPage>('items?'+params,controller.signal).then(data=>{if(!controller.signal.aborted)setResult(data);})
      .catch(e=>{if(!controller.signal.aborted)setError(e.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return()=>controller.abort();
  },[resourceId,filters,page,retry]);
  useEffect(()=>()=>{active.current?.abort();logoutController.current?.abort();},[]);
  useEffect(()=>{metadataMounted.current=true;return()=>{metadataMounted.current=false;for(const controller of metadataRequests.current)controller.abort();metadataRequests.current.clear();};},[]);
  const leave=()=>{
    if(loggingOut.current)return false;
    if(dirty && !window.confirm('저장하지 않은 변경이 있습니다. 다른 화면으로 이동할까요?'))return false;
    abortMetadata();documentRef.current=null;
    setRestoreNotice(null);setTrashNotice(null);setVisibilityNotice(null);saving.current=false;restoring.current=false;trashing.current=false;changingVisibility.current=false;uploading.current=false;composition.current=false;setSaveBusy(false);setRestoreBusy(false);setTrashBusy(false);setVisibilityBusy(false);setUploadBusy(false);setComposing(false);setCreating(null);setPhotoToInsert(null);setFeaturedToSelect(null);setGalleryToInsert(null);setInsertedTokens([]);generation.current++;active.current?.abort();pending.current=null;setDirty(false);setHistory(null);setHistoryBusy(false);setHistoryError(null);return true;
  };
  const open=async(id:string)=>{
    if(!resourceId || !leave())return;active.current?.abort();const controller=new AbortController();active.current=controller;
    setResult(null);setDocument(null);setLoading(true);setError(null);
    try{const doc=await read<EditorDocument>('detail?'+new URLSearchParams({resource:resourceId,id}),controller.signal);if(!controller.signal.aborted)setDocument(doc);}
    catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'자료를 불러올 수 없습니다.');}
    finally{if(!controller.signal.aborted)setLoading(false);}
  };
  const startCreate=()=>{if(!resource || !createCategory(resource) || !leave())return;setDocument(null);setLoading(false);setError(null);setCreating(resource.id);};
  const create=async(input:EditorCreateInput,signal:AbortSignal)=>{
    if(loggingOut.current || !resource || creating!==resource.id || input.resource!==resource.id || input.category!==createCategory(resource))throw new EditorRequestError('FORBIDDEN');
    const initiated=generation.current;active.current?.abort();const controller=new AbortController();active.current=controller;
    const abort=()=>controller.abort();signal.addEventListener('abort',abort,{once:true});if(signal.aborted)controller.abort();
    creatingDraft.current++;setCreateBusy(true);
    try{
      const response=await fetch('/api/cms/create',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({resource:input.resource,title:input.title,category:input.category,mutationId:input.mutationId})});
      if(!response.ok){const data=await response.json().catch(()=>null);throw new EditorRequestError(typeof data?.error?.code==='string'?data.error.code:'SOURCE_UNAVAILABLE');}
      const doc:unknown=await response.json();if(!createdOwner(doc,input))throw new EditorRequestError('SOURCE_UNAVAILABLE');
      if(controller.signal.aborted || signal.aborted || generation.current!==initiated)return;
      setCreating(null);setDocument(doc);setDirty(false);setLoading(false);setError(null);
    }finally{signal.removeEventListener('abort',abort);creatingDraft.current=Math.max(0,creatingDraft.current-1);if(metadataMounted.current)setCreateBusy(creatingDraft.current>0);}
  };
  const save=async(input:EditorSaveInput)=>{
    const payload={id:input.id,resource:input.resource,version:input.version,title:input.title,html:input.html,category:input.category,intent:input.intent,...(Object.hasOwn(input,'featuredMedia')?{featuredMedia:input.featuredMedia}:{})};
    const initiated=generation.current;
    if(loggingOut.current || restoring.current || trashing.current || changingVisibility.current || document?.status==='trash')throw new EditorRequestError('FORBIDDEN');
    saving.current=true;setSaveBusy(true);setRestoreNotice(null);setTrashNotice(null);setVisibilityNotice(null);
    try{
    const hash=JSON.stringify(payload);
    if(pending.current?.hash!==hash)pending.current={hash,id:crypto.randomUUID()};
    const mutationId=pending.current.id;
    const response=await fetch('/api/cms/save',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,mutationId})});
    if(!response.ok){const data=await response.json().catch(()=>null);throw new EditorRequestError(typeof data?.error?.code==='string'?data.error.code:'SOURCE_UNAVAILABLE');}
    const saved:EditorDocument=await response.json();
    if(pending.current?.id===mutationId)pending.current=null;
    if(generation.current===initiated){active.current?.abort();setDocument(saved);setHistory(null);setHistoryBusy(false);setHistoryError(null);}
    return saved;
    }finally{if(generation.current===initiated){saving.current=false;setSaveBusy(false);}}
  };
  const restore=async(input:EditorRestoreInput,signal:AbortSignal)=>{
    if(loggingOut.current || !document || !resourceId || input.id!==document.id || input.resource!==document.resource || input.version!==document.version || !['draft','publish'].includes(document.status) || !document.operations.edit || !document.compatibility.editable || !history?.canRestore || history.version!==document.version || saving.current || restoring.current || trashing.current || changingVisibility.current || uploading.current || composition.current)throw new EditorRequestError('FORBIDDEN');
    const initiated=generation.current;const original=document;const controller=new AbortController();active.current?.abort();active.current=controller;
    const abort=()=>controller.abort();signal.addEventListener('abort',abort,{once:true});if(signal.aborted)controller.abort();
    restoring.current=true;setRestoreBusy(true);setRestoreNotice(null);setVisibilityNotice(null);
    try{
      const response=await fetch('/api/cms/restore',{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({id:input.id,resource:input.resource,version:input.version,revisionId:input.revisionId,revisionVersion:input.revisionVersion,mutationId:input.mutationId})});
      if(!response.ok){const data=await response.json().catch(()=>null);throw new EditorRequestError(typeof data?.error?.code==='string'?data.error.code:'SOURCE_UNAVAILABLE');}
      const saved:EditorDocument=await response.json();
      if(saved.id!==original.id || saved.resource!==original.resource || saved.source!=='wordpress' || saved.status!==original.status || saved.publishedAt!==original.publishedAt || saved.createdAt!==original.createdAt || saved.publicId!==original.publicId || typeof saved.html!=='string' || typeof saved.title!=='string' || !/^sha256:[a-f0-9]{64}$/.test(saved.version))throw new EditorRequestError('SOURCE_UNAVAILABLE');
      if(controller.signal.aborted || signal.aborted || generation.current!==initiated)return;
      setPhotoToInsert(null);setFeaturedToSelect(null);setGalleryToInsert(null);setInsertedTokens([]);pending.current=null;setDirty(false);setHistory(null);setHistoryBusy(false);setHistoryError(null);
      setDocument(saved);setEditorEpoch(n=>n+1);setRestoreNotice('수정 이력을 복원했습니다.');
    }finally{signal.removeEventListener('abort',abort);if(generation.current===initiated){restoring.current=false;setRestoreBusy(false);}}
  };
  const trashAction=async(operation:'trash'|'untrash',input:EditorTrashInput,signal:AbortSignal)=>{
    if(loggingOut.current || !document || input.id!==document.id || input.resource!==document.resource || input.version!==document.version || document.operations.view!==true || document.trash?.[operation]!==true || (operation==='trash'?!['draft','publish'].includes(document.status):document.status!=='trash') || saving.current || restoring.current || trashing.current || changingVisibility.current || uploading.current || composition.current)throw new EditorRequestError('FORBIDDEN');
    const original=document,initiated=generation.current,controller=new AbortController();active.current?.abort();active.current=controller;
    const abort=()=>controller.abort();signal.addEventListener('abort',abort,{once:true});if(signal.aborted)controller.abort();
    trashing.current=true;setTrashBusy(true);setTrashNotice(null);setRestoreNotice(null);setVisibilityNotice(null);
    try{
      const response=await fetch('/api/cms/'+operation,{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({id:input.id,resource:input.resource,version:input.version,mutationId:input.mutationId})});
      if(!response.ok){const data=await response.json().catch(()=>null);throw new EditorRequestError(typeof data?.error?.code==='string'?data.error.code:'SOURCE_UNAVAILABLE');}
      const saved:EditorDocument=await response.json();
      if(!saved || saved.id!==original.id || saved.resource!==original.resource || saved.source!=='wordpress' || saved.sourceId!==original.sourceId || saved.publicId!==original.publicId || saved.status!==(operation==='trash'?'trash':'draft') || typeof saved.html!=='string' || typeof saved.title!=='string' || !/^sha256:[a-f0-9]{64}$/.test(saved.version) || saved.publicUrl!==null || saved.operations?.view!==true || (operation==='trash' && (saved.html!=='' || saved.featuredPhoto!==null || saved.operations.edit!==false || saved.compatibility?.editable!==false || saved.lifecycle?.publish!==false || saved.lifecycle?.unpublish!==false)))throw new EditorRequestError('SOURCE_UNAVAILABLE');
      if(controller.signal.aborted || signal.aborted || initiated!==generation.current)return;
      setPhotoToInsert(null);setFeaturedToSelect(null);setGalleryToInsert(null);setInsertedTokens([]);pending.current=null;setDirty(false);setHistory(null);setHistoryBusy(false);setHistoryError(null);
      setDocument(saved);setEditorEpoch(n=>n+1);setTrashNotice(operation==='trash'?'휴지통으로 이동했습니다.':'초안으로 되돌렸습니다.');
    }finally{signal.removeEventListener('abort',abort);if(initiated===generation.current){trashing.current=false;setTrashBusy(false);}}
  };
  const visibilityAction=async(input:EditorVisibilityInput,signal:AbortSignal)=>{
    if(loggingOut.current || !document || input.id!==document.id || input.resource!==document.resource || input.version!==document.version || document.operations.view!==true || document.visibility?.[input.intent]!==true || saving.current || restoring.current || trashing.current || changingVisibility.current || uploading.current || composition.current)throw new EditorRequestError('FORBIDDEN');
    const original=document,initiated=generation.current,controller=new AbortController();active.current?.abort();active.current=controller;
    const abort=()=>controller.abort();signal.addEventListener('abort',abort,{once:true});if(signal.aborted)controller.abort();
    changingVisibility.current=true;setVisibilityBusy(true);setVisibilityNotice(null);setTrashNotice(null);setRestoreNotice(null);
    try{
      const payload={id:input.id,resource:input.resource,version:input.version,intent:input.intent,mutationId:input.mutationId,...(input.intent==='schedule'?{scheduledAt:input.scheduledAt}:{})};
      const response=await fetch('/api/cms/visibility',{method:'POST',cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
      if(!response.ok){const data=await response.json().catch(()=>null);throw new EditorRequestError(typeof data?.error?.code==='string'?data.error.code:'SOURCE_UNAVAILABLE');}
      const saved:EditorDocument=await response.json(),expected=input.intent==='private'?'private':input.intent==='schedule'?'future':'draft';
      if(!saved || saved.id!==original.id || saved.resource!==original.resource || saved.source!=='wordpress' || saved.sourceId!==original.sourceId || saved.publicId!==original.publicId || saved.status!==expected || typeof saved.html!=='string' || typeof saved.title!=='string' || !/^sha256:[a-f0-9]{64}$/.test(saved.version) || saved.operations?.view!==true || typeof saved.operations.edit!=='boolean' || typeof saved.compatibility?.editable!=='boolean' || !Array.isArray(saved.compatibility.warnings) || saved.publicUrl!==null || (input.intent==='schedule'?saved.scheduledAt!==input.scheduledAt:saved.createdAt!==original.createdAt || saved.publishedAt!==original.publishedAt) || (expected!=='draft' && (saved.lifecycle?.publish!==false || saved.lifecycle?.unpublish!==false)))throw new EditorRequestError('SOURCE_UNAVAILABLE');
      if(controller.signal.aborted || signal.aborted || initiated!==generation.current)return;
      setPhotoToInsert(null);setFeaturedToSelect(null);setGalleryToInsert(null);setInsertedTokens([]);pending.current=null;setDirty(false);setHistory(null);setHistoryBusy(false);setHistoryError(null);
      setDocument(saved);setEditorEpoch(n=>n+1);setVisibilityNotice({private:'비공개로 전환했습니다.',draft:'초안으로 전환했습니다.',schedule:'예약 게시를 설정했습니다.',cancelSchedule:'예약을 취소하고 초안으로 전환했습니다.'}[input.intent]);
    }finally{signal.removeEventListener('abort',abort);if(initiated===generation.current){changingVisibility.current=false;setVisibilityBusy(false);}}
  };
  const revisions=async()=>{
    if(loggingOut.current || !document || !resourceId || document.status==='trash' || saving.current || restoring.current || trashing.current || changingVisibility.current)return;
    active.current?.abort();const controller=new AbortController();active.current=controller;
    const initiated=generation.current;setHistoryBusy(true);setHistoryError(null);
    try{const data=await read<RevisionPage>('revisions?'+new URLSearchParams({resource:resourceId,id:document.id}),controller.signal);if(!controller.signal.aborted && initiated===generation.current)setHistory(data);}
    catch(e){if(!controller.signal.aborted && initiated===generation.current)setHistoryError(e instanceof Error?e.message:'수정 이력을 불러올 수 없습니다.');}
    finally{if(!controller.signal.aborted && initiated===generation.current)setHistoryBusy(false);}
  };
  const metadataAllowed=(input:LinkMetadataInput)=>{
    const current=documentRef.current;
    return !loggingOut.current && metadataMounted.current && !!current && current.source==='wordpress' && current.status!=='trash' && current.id===input.id && current.resource===input.resource && current.resource===resourceId && current.version===input.version && current.operations.view===true && current.operations.edit===true && current.compatibility.editable===true && !saving.current && !restoring.current && !trashing.current && !changingVisibility.current && !uploading.current && !composition.current;
  };
  const metadataGeneration=generation.current;
  const linkMetadata=async(input:LinkMetadataInput,signal:AbortSignal)=>{
    if(metadataGeneration!==generation.current || !metadataAllowed(input))throw new EditorRequestError('FORBIDDEN');
    if(signal.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
    const initiated=generation.current,controller=new AbortController();metadataRequests.current.add(controller);
    const combined=AbortSignal.any([signal,controller.signal]);
    try{
      const result=await requestLinkMetadata(input,combined);
      if(combined.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
      if(initiated!==generation.current || !metadataAllowed(input))throw new EditorRequestError('FORBIDDEN');
      return result;
    }finally{metadataRequests.current.delete(controller);}
  };
  const linkThumbnail=async(input:LinkThumbnailInput,signal:AbortSignal)=>{
    if(metadataGeneration!==generation.current || !metadataAllowed(input))throw new EditorRequestError('FORBIDDEN');
    if(signal.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
    const initiated=generation.current,controller=new AbortController();metadataRequests.current.add(controller);
    const combined=AbortSignal.any([signal,controller.signal]);
    try{
      const result=await requestLinkThumbnail(input,combined);
      if(combined.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
      if(initiated!==generation.current || !metadataAllowed(input))throw new EditorRequestError('FORBIDDEN');
      return result;
    }finally{metadataRequests.current.delete(controller);}
  };
  const metadataEnabled=!!document && document.resource===resourceId && document.status!=='trash' && document.source==='wordpress' && document.operations.view && document.operations.edit && document.compatibility.editable && !saveBusy && !restoreBusy && !trashBusy && !visibilityBusy && !uploadBusy && !composing;
  const logout=async()=>{
    if(loggingOut.current || creatingDraft.current || saving.current || restoring.current || trashing.current || changingVisibility.current || uploading.current || composition.current)return;
    if(dirty && !window.confirm('저장하지 않은 변경이 있습니다. 저장하지 않고 로그아웃할까요?'))return;
    const controller=new AbortController();logoutController.current=controller;loggingOut.current=true;setLogoutPending(true);setLogoutError(null);
    let completed=false;
    try{
      await requestLogout(controller.signal);
      if(controller.signal.aborted || !metadataMounted.current)return;
      completed=true;
      generation.current++;active.current?.abort();abortMetadata();navigateAfterLogout();
    }catch{if(!controller.signal.aborted && metadataMounted.current)setLogoutError(LOGOUT_ERROR);}
    finally{if(metadataMounted.current && !completed){loggingOut.current=false;setLogoutPending(false);}if(logoutController.current===controller)logoutController.current=null;}
  };
  const choosePhoto=(asset:CmsMediaLibraryItem,token:string)=>{if(document?.operations.edit && document.compatibility.editable)setPhotoToInsert({asset,token,version:document.version});};
  const chooseFeatured=(asset:CmsMediaLibraryItem,token:string)=>{if(document?.operations.edit && document.compatibility.editable)setFeaturedToSelect({asset,token,version:document.version});};
  const chooseGallery=(assets:CmsMediaLibraryItem[],token:string,sourceTokens?:string[])=>{if(document?.operations.edit && document.compatibility.editable)setGalleryToInsert({assets,token,sourceTokens,version:document.version});};
  return <><p className="prototype-note" role="status">메뉴를 선택해 자료를 확인하세요.</p>
    <WorkspaceShell resources={resources} selectedResourceId={resourceId} actorLabel={actorLabel}
      onLogout={logout} logoutPending={logoutPending} logoutBlocked={saveBusy || restoreBusy || trashBusy || visibilityBusy || uploadBusy || composing || createBusy} logoutError={logoutError}
      onCompositionStartCapture={()=>{composition.current=true;setComposing(true);}} onCompositionEndCapture={()=>{composition.current=false;setComposing(false);}}
      onSelect={id=>{if(!leave())return;setResourceId(id);setPage(1);setFilters({q:'',status:'all',sort:'modified_desc'});}}>
      {!resource?<p>열람할 수 있는 업무 메뉴가 없습니다.</p>:creating===resource.id && category?<WorkspacePanel resource={resource}><DraftCreateForm key={resource.id} resource={resource.id as EditorCreateInput['resource']} category={category} onCreate={create} onDirtyChange={setDirty} onCancel={()=>{if(leave())setCreating(null);}}/></WorkspacePanel>:document?<div className="prototype-editor">
        <button type="button" className="button" onClick={()=>{if(!leave())return;setDocument(null);setRetry(n=>n+1);}}>목록으로</button>
        <TrashActions key={'trash:'+document.resource+':'+document.id+':'+document.version} document={document} blocked={saveBusy || restoreBusy || trashBusy || visibilityBusy || uploadBusy || composing} dirty={dirty} onAction={trashAction}/>
        {trashNotice && <p role="status">{trashNotice}</p>}
        {document.status!=='trash' && <>
        <VisibilityActions key={'visibility:'+document.resource+':'+document.id+':'+document.version} document={document} blocked={saveBusy || restoreBusy || trashBusy || visibilityBusy || uploadBusy || composing} dirty={dirty} onAction={visibilityAction}/>
        {visibilityNotice && <p role="status">{visibilityNotice}</p>}
        <button type="button" className="button" disabled={historyBusy || saveBusy || restoreBusy || trashBusy || visibilityBusy} onClick={revisions}>{historyBusy?'이력 불러오는 중…':'수정 이력'}</button>
        {historyError && <p role="alert">{historyError}</p>}
        {restoreNotice && <p role="status">{restoreNotice}</p>}
        {history && <RevisionHistory key={'history:'+document.resource+':'+document.id+':'+document.version} resource={document.resource} id={document.id} version={document.version} page={history} enabled={['draft','publish'].includes(document.status) && document.operations.edit && document.compatibility.editable} blocked={saveBusy || restoreBusy || trashBusy || visibilityBusy || uploadBusy || composing} dirty={dirty} onRestore={restore}/>}
        <DocumentMedia key={document.resource+':'+document.id+':'+document.version} resource={document.resource} id={document.id} enabled={document.operations.edit && document.compatibility.editable && !restoreBusy && !trashBusy && !visibilityBusy} onInsert={choosePhoto} onFeatured={chooseFeatured} onInsertGallery={chooseGallery}/>
        {document.operations.edit && document.compatibility.editable && <PendingMediaUploads key={'upload:'+document.resource+':'+document.id+':'+editorEpoch} resource={document.resource} id={document.id} version={document.version} enabled={!restoreBusy && !trashBusy && !visibilityBusy} onBusyChange={busy=>{uploading.current=busy;setUploadBusy(busy);}} insertedTokens={insertedTokens} onInsert={choosePhoto} onFeatured={chooseFeatured} onInsertGallery={chooseGallery}/>}
        <div data-revision-editor-lock inert={restoreBusy || trashBusy || visibilityBusy} onCompositionStartCapture={()=>{composition.current=true;setComposing(true);}} onCompositionEndCapture={()=>{composition.current=false;setComposing(false);}}><BlogEditor key={'editor:'+document.resource+':'+document.id+':'+editorEpoch} featuredToSelect={featuredToSelect} galleryToInsert={galleryToInsert} onFeaturedSelected={token=>setFeaturedToSelect(current=>current?.token===token?null:current)} onGalleryInserted={token=>{if(galleryToInsert?.token===token)setInsertedTokens(rows=>[...new Set([...rows,...(galleryToInsert.sourceTokens??[])])]);setGalleryToInsert(current=>current?.token===token?null:current);}} photoToInsert={photoToInsert} onPhotoInserted={token=>{setInsertedTokens(rows=>rows.includes(token)?rows:[...rows,token]);setPhotoToInsert(current=>current?.token===token?null:current);}} initialDocument={document} onLinkMetadata={metadataEnabled?linkMetadata:undefined} onLinkThumbnail={metadataEnabled?linkThumbnail:undefined} allowPublish={document.lifecycle?.publish===true} onDirtyChange={setDirty} onSave={document.operations.edit && document.compatibility.editable && !restoreBusy && !trashBusy && !visibilityBusy?save:undefined}/></div>
        </>}
      </div>:<WorkspacePanel resource={resource}><ContentGrid resource={resource} result={result} loading={loading} error={error}
        filters={filters} onFiltersChange={f=>{if(!leave())return;setFilters(f);setPage(1);}} onPageChange={n=>{if(leave())setPage(n);}} onRetry={()=>{if(leave())setRetry(n=>n+1);}} onEdit={open} onCreate={category?startCreate:undefined}/></WorkspacePanel>}
    </WorkspaceShell></>;
}
