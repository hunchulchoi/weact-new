'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {CmsCurrentMediaReceipt,CmsMediaSelectionReceipt} from '@/contracts/media-selection-receipt';
import type { CmsMediaLibraryItem } from '@/contracts/media-library';
import type { CmsGridColumnVisibility, CmsFilters, CmsResource, ContentPage, EditorDocument, EditorSaveInput } from '@/contracts/cms';
import { WorkspaceShell } from './workspace-shell';
import { WorkspacePanel } from './workspace-panel';
import { ContentGrid } from './content-grid';
import {isFixedPageResource,fixedPageCandidate,fixedPageDocument,FIXED_PAGE_MISSING,FIXED_PAGE_AMBIGUOUS} from '@/lib/fixed-page-entry';
import { BlogEditor } from './blog-editor';
import {requestContentPreview,type PreviewRequest} from './ContentPreview';
import { DocumentMedia } from './document-media';
import { PendingMediaUploads, type PendingMediaUploadPicker } from './PendingMediaUploads';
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
import {DEFAULT_CMS_FILTERS,type CmsGridNavigation} from '@/contracts/cms-grid-navigation';
import {cmsGridUrl,parseCmsGridSearch} from '@/lib/cms-grid-navigation';
import {LOGOUT_ERROR,navigateAfterLogout,requestLogout} from '@/lib/logout-client';
import {createBulkPublication} from '@/lib/bulk-publication';
import {readConflictDocument,conflictMediaAllowed,missingConflictPhotos,validateCurrentMediaReceipt} from '@/lib/editor-conflict-client';
import type {BulkPublicationController,BulkPublicationIntent,BulkPublicationResult,BulkPublicationTarget} from '@/contracts/cms-bulk-publication';
import {BulkPublicationStatus} from './BulkPublicationStatus';
import {publishLegacyDocument} from '@/lib/legacy-publication-client';
const DEFAULT_GRID_COLUMNS:CmsGridColumnVisibility={author:true,modifiedAt:true,publicUrl:true};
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
export function AuthenticatedWorkspace({actorLabel,resources,initialResourceId,initialPage,initialDocument=null,initialFilters=DEFAULT_CMS_FILTERS,initialPageNumber=1}:{actorLabel:string;resources:CmsResource[];initialResourceId:string|null;initialPage:ContentPage|null;initialDocument?:EditorDocument|null;initialFilters?:CmsFilters;initialPageNumber?:number}) {
  const allowedIds=resources.filter(item=>item.operations.view).map(item=>item.id);
  const seed:CmsGridNavigation={resource:allowedIds.includes(initialResourceId??'')?initialResourceId:null,id:initialDocument?.resource===initialResourceId&&allowedIds.includes(initialResourceId??'')?initialDocument.id:null,filters:{...initialFilters},page:initialPageNumber};
  const [resourceId,setResourceId]=useState(seed.resource);
  const [gridColumns,setGridColumns]=useState<{resource:string|null;visibility:CmsGridColumnVisibility}>({resource:seed.resource,visibility:{...DEFAULT_GRID_COLUMNS}});
  const navigation=useRef<CmsGridNavigation>(seed),position=useRef(0),knownPositions=useRef(new Map<number,string>()),historyRestoring=useRef<{position:number;uri:string}|null>(null),popHandler=useRef<(event:PopStateEvent)=>void>(()=>{});
  const pendingQuery=useRef<CmsFilters|null>(null),filtersRef=useRef<CmsFilters>({...initialFilters});
  const scope=useRef({actorLabel,resources,initialResourceId,initialPage,initialDocument,initialFilters,initialPageNumber});
  const selectionScopeLive=useRef(scope.current);selectionScopeLive.current={actorLabel,resources,initialResourceId,initialPage,initialDocument,initialFilters,initialPageNumber};

  const [returnFocus,setReturnFocus]=useState<{id:string;token:object;origin:Element|null;scope:typeof scope.current;resource:string;filters:string;page:number}|null>(null);
  const sameInitialScope=(owner:typeof scope.current)=>{const now=selectionScopeLive.current;return owner.actorLabel===now.actorLabel&&owner.resources===now.resources&&owner.initialResourceId===now.initialResourceId&&owner.initialPage===now.initialPage&&owner.initialDocument===now.initialDocument&&owner.initialFilters===now.initialFilters&&owner.initialPageNumber===now.initialPageNumber;};
  const gridReturnFocus=returnFocus&&sameInitialScope(returnFocus.scope)&&returnFocus.resource===resourceId&&returnFocus.filters===JSON.stringify(filtersRef.current)&&returnFocus.page===navigation.current.page?returnFocus:null;
  const [creating,setCreating]=useState<string|null>(null);
  const [filters,setFilters]=useState<CmsFilters>({...initialFilters});
  const [page,setPage]=useState(initialPageNumber);const [retry,setRetry]=useState(0);
  const documentRef=useRef<EditorDocument|null>(initialDocument),metadataMounted=useRef(false);
  const uploadPicker=useRef<PendingMediaUploadPicker|null>(null);
  const selectionHost=useRef<HTMLDivElement|null>(null);
  const metadataRequests=useRef(new Set<AbortController>());
  const abortMetadata=()=>{for(const controller of metadataRequests.current)controller.abort();metadataRequests.current.clear();};
  const [currentMediaReceipts,setCurrentMediaReceipts]=useState<readonly CmsCurrentMediaReceipt[]>([]);
  const mediaReceipts=useRef(currentMediaReceipts);mediaReceipts.current=currentMediaReceipts;
  const setMediaReceipts=(rows:readonly CmsCurrentMediaReceipt[])=>{mediaReceipts.current=rows;setCurrentMediaReceipts(rows);};
  const [result,setResult]=useState(initialPage);const [document,setDocumentState]=useState<EditorDocument|null>(initialDocument);
  const setDocument=(value:EditorDocument|null)=>{const previous=documentRef.current;if(!value||previous?.id!==value.id||previous.resource!==value.resource||previous.version!==value.version||previous.editingScope!==value.editingScope||!value.operations.view||!value.operations.edit||!value.compatibility.editable)setMediaReceipts([]);abortMetadata();documentRef.current=value;setDocumentState(value);};
  documentRef.current=document;
  const [loading,setLoading]=useState(false);const [error,setError]=useState<string|null>(null);
  const [legacyPublishBusy,setLegacyPublishBusy]=useState(false),[legacyPublishError,setLegacyPublishError]=useState(''),[legacyPublishNotice,setLegacyPublishNotice]=useState('');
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
  const legacyPublishing=useRef(false);
  const [trashNotice,setTrashNotice]=useState<string|null>(null);
  const [visibilityNotice,setVisibilityNotice]=useState<string|null>(null);
  const [editorEpoch,setEditorEpoch]=useState(0),[restoreNotice,setRestoreNotice]=useState<string|null>(null);
  const [historyBusy,setHistoryBusy]=useState(false);const [historyError,setHistoryError]=useState<string|null>(null);
  const [bulkBusy,setBulkBusy]=useState(false),[bulkState,setBulkState]=useState<{intent:BulkPublicationIntent;snapshot:BulkPublicationResult}|null>(null);
  const bulkProcessing=useRef(false),bulkOperation=useRef<BulkPublicationController|null>(null),bulkNetwork=useRef<AbortController|null>(null);
  const disposeBulk=()=>{const operation=bulkOperation.current;bulkOperation.current=null;bulkNetwork.current?.abort();bulkNetwork.current=null;operation?.dispose();bulkProcessing.current=false;};
  const clearBulk=()=>{disposeBulk();setBulkBusy(false);setBulkState(null);};
  const [conflictReadBusy,setConflictReadBusy]=useState(false),[conflictBaseline,setConflictBaseline]=useState<EditorDocument|null>(null),[conflictMediaNotice,setConflictMediaNotice]=useState<string|null>(null);
  const comparing=useRef(false),conflictController=useRef<AbortController|null>(null);
  const pending=useRef<{hash:string;id:string}|null>(null);
  const first=useRef(true);const active=useRef<AbortController|null>(null);
  const resource=resources.find(r=>r.id===resourceId && r.operations.view);
  filtersRef.current=filters;
  const category=createCategory(resource);
  const historyState=(at:number)=>({...((window.history.state&&typeof window.history.state==='object'&&!Array.isArray(window.history.state))?window.history.state:{}),__weactCmsGrid:{version:1,position:at}});
  const replaceCurrent=()=>{const uri=cmsGridUrl(navigation.current);window.history.replaceState(historyState(position.current),'',uri);knownPositions.current.set(position.current,uri);};
  const writeNavigation=(next:CmsGridNavigation,mode:'push'|'replace')=>{
    const uri=cmsGridUrl(next);parseCmsGridSearch(uri.slice('/admin'.length),allowedIds);
    if(next.resource!==navigation.current.resource)setGridColumns({resource:next.resource,visibility:{...DEFAULT_GRID_COLUMNS}});
    if(mode==='push'){
      for(const at of knownPositions.current.keys())if(at>position.current)knownPositions.current.delete(at);
      position.current++;window.history.pushState(historyState(position.current),'',uri);
    }else window.history.replaceState(historyState(position.current),'',uri);
    knownPositions.current.set(position.current,uri);navigation.current=next;
  };
  useEffect(()=>{
    const old=scope.current;
    const changed=old.actorLabel!==actorLabel||old.resources!==resources||old.initialResourceId!==initialResourceId||old.initialPage!==initialPage||old.initialDocument!==initialDocument||old.initialFilters!==initialFilters||old.initialPageNumber!==initialPageNumber;
    if(changed){
      setReturnFocus(null);
      setGridColumns({resource:seed.resource,visibility:{...DEFAULT_GRID_COLUMNS}});
      clearBulk();
      const authorityChanged=old.actorLabel!==actorLabel||old.resources!==resources;
      const freshDocument=authorityChanged&&old.initialDocument===initialDocument?null:initialDocument;
      const freshPage=authorityChanged&&old.initialPage===initialPage?null:initialPage;
      const scopedSeed={...seed,id:freshDocument?.resource===seed.resource?freshDocument.id:null};
      comparing.current=false;setConflictReadBusy(false);setConflictBaseline(null);setConflictMediaNotice(null);setMediaReceipts([]);conflictController.current?.abort();
      generation.current++;active.current?.abort();abortMetadata();logoutController.current?.abort();
      saving.current=false;restoring.current=false;trashing.current=false;changingVisibility.current=false;uploading.current=false;composition.current=false;creatingDraft.current=0;loggingOut.current=false;
      setSaveBusy(false);setRestoreBusy(false);setTrashBusy(false);setVisibilityBusy(false);setUploadBusy(false);setComposing(false);setCreateBusy(false);setLogoutPending(false);setLogoutError(null);
      setPhotoToInsert(null);setFeaturedToSelect(null);setGalleryToInsert(null);setInsertedTokens([]);pending.current=null;pendingQuery.current=null;
      setCreating(null);setDirty(false);setHistory(null);setHistoryBusy(false);setHistoryError(null);setRestoreNotice(null);setTrashNotice(null);setVisibilityNotice(null);setError(null);setLoading(false);
      setResourceId(seed.resource);setFilters({...initialFilters});filtersRef.current={...initialFilters};setPage(initialPageNumber);setResult(seed.resource?freshPage:null);setDocument(seed.resource&&freshDocument?.resource===seed.resource?freshDocument:null);setEditorEpoch(value=>value+1);
      navigation.current=scopedSeed;first.current=Boolean(!seed.resource||freshPage||freshDocument);setRetry(value=>value+1);
    }
    scope.current={actorLabel,resources,initialResourceId,initialPage,initialDocument,initialFilters,initialPageNumber};
    position.current=0;knownPositions.current.clear();historyRestoring.current=null;replaceCurrent();
  },[actorLabel,resources,initialResourceId,initialPage,initialDocument,initialFilters,initialPageNumber]);
  useEffect(()=>{
    const onPop=(event:PopStateEvent)=>popHandler.current(event);window.addEventListener('popstate',onPop);
    return()=>window.removeEventListener('popstate',onPop);
  },[]);
  useEffect(()=>{
    let suppliedPage:ContentPage|null=null;
    if(first.current){
      first.current=false;
      if(!isFixedPageResource(resource) || initialDocument)return;
      if(initialPage){try{if(!fixedPageCandidate(initialPage,resourceId!))return;}catch(e){setError(e instanceof Error?e.message:'자료를 불러올 수 없습니다.');return;}suppliedPage=initialPage;}
    }
    if(!resourceId||!allowedIds.includes(resourceId)||composition.current||pendingQuery.current)return;
    const nav=navigation.current;if(nav.resource!==resourceId)return;
    active.current?.abort();const controller=new AbortController();active.current=controller;const initiated=generation.current,ownerScope=scope.current;
    const current=()=>!controller.signal.aborted&&generation.current===initiated&&sameInitialScope(ownerScope)&&navigation.current.resource===resourceId;
    setLoading(true);setResult(null);setDocument(null);setError(null);
    const load=async()=>{
      if(isFixedPageResource(resource)){
        const listing=nav.id?null:suppliedPage??await read<ContentPage>('items?'+new URLSearchParams({...DEFAULT_CMS_FILTERS,resource:resourceId,page:'1',perPage:'20'}),controller.signal);
        if(!current())return;
        const id=nav.id??fixedPageCandidate(listing!,resourceId);
        if(!id){setResult(listing);return;}
        const loaded=await read<EditorDocument>('detail?'+new URLSearchParams({resource:resourceId,id}),controller.signal);
        if(!current())return;
        const liveResource=selectionScopeLive.current.resources.find(row=>row.id===resourceId&&row.operations.view);
        if(!liveResource)throw new Error(ERRORS.FORBIDDEN);
        const doc=fixedPageDocument(loaded,liveResource,id);
        // Resolve the existing menu history entry, rather than adding an intermediate list step.
        if(!nav.id)writeNavigation({...nav,id},'replace');
        setDocument(doc);return;
      }
      const path=nav.id?'detail?'+new URLSearchParams({resource:resourceId,id:nav.id}):'items?'+new URLSearchParams({...nav.filters,resource:resourceId,page:String(nav.page),perPage:'20'});
      const data=await read<ContentPage|EditorDocument>(path,controller.signal);
      if(current()){if(nav.id){const doc=data as EditorDocument;if(doc.id!==nav.id||doc.resource!==resourceId)throw new Error('자료를 불러올 수 없습니다.');setDocument(doc);}else setResult(data as ContentPage);}
    };
    load().catch(e=>{if(current())setError(e instanceof Error?e.message:'자료를 불러올 수 없습니다.');}).finally(()=>{if(current())setLoading(false);});
    return()=>controller.abort();
  },[resourceId,filters,page,retry]);
  useEffect(()=>()=>{conflictController.current?.abort();active.current?.abort();logoutController.current?.abort();disposeBulk();},[]);
  useEffect(()=>{metadataMounted.current=true;return()=>{metadataMounted.current=false;for(const controller of metadataRequests.current)controller.abort();metadataRequests.current.clear();};},[]);
  useEffect(()=>{
    if(!document||!currentMediaReceipts.length)return;
    const initiated=generation.current,owner=documentRef.current;
    const expiry=Math.min(...currentMediaReceipts.map(receipt=>receipt.expiresAt));
    const timer=setTimeout(()=>{if(generation.current!==initiated||documentRef.current!==owner)return;setMediaReceipts(mediaReceipts.current.filter(receipt=>receipt.expiresAt>Date.now()));},Math.max(0,expiry-Date.now()));
    return()=>clearTimeout(timer);
  },[currentMediaReceipts,document]);
  const leave=()=>{
    if(comparing.current || bulkProcessing.current || loggingOut.current || creatingDraft.current || saving.current || restoring.current || trashing.current || changingVisibility.current || uploading.current || composition.current || legacyPublishing.current || historyRestoring.current)return false;
    if(dirty && !window.confirm('저장하지 않은 변경이 있습니다. 다른 화면으로 이동할까요?'))return false;
    setReturnFocus(null);conflictController.current?.abort();setConflictBaseline(null);setConflictMediaNotice(null);setMediaReceipts([]);abortMetadata();documentRef.current=null;
    clearBulk();
    setRestoreNotice(null);setTrashNotice(null);setVisibilityNotice(null);saving.current=false;restoring.current=false;trashing.current=false;changingVisibility.current=false;uploading.current=false;composition.current=false;setSaveBusy(false);setRestoreBusy(false);setTrashBusy(false);setVisibilityBusy(false);setUploadBusy(false);setComposing(false);setCreating(null);setPhotoToInsert(null);setFeaturedToSelect(null);setGalleryToInsert(null);setInsertedTokens([]);generation.current++;active.current?.abort();pending.current=null;setDirty(false);setHistory(null);setHistoryBusy(false);setHistoryError(null);return true;
  };
  const open=async(id:string)=>{
    if(!resourceId || !resource || !(/^(?:wp:[1-9][0-9]*|legacy:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i.test(id)) || !leave())return;active.current?.abort();const controller=new AbortController();active.current=controller;const initiated=generation.current;
    setResult(null);setDocument(null);setLoading(true);setError(null);
    try{const doc=await read<EditorDocument>('detail?'+new URLSearchParams({resource:resourceId,id}),controller.signal);if(!controller.signal.aborted&&generation.current===initiated){if(doc.id!==id||doc.resource!==resourceId)throw new Error('자료를 불러올 수 없습니다.');writeNavigation({...navigation.current,id},'push');setDocument(doc);}}
    catch(e){if(!controller.signal.aborted&&generation.current===initiated)setError(e instanceof Error?e.message:'자료를 불러올 수 없습니다.');}
    finally{if(!controller.signal.aborted&&generation.current===initiated)setLoading(false);}
  };
  const navigateList=(next:CmsGridNavigation,mode:'push'|'replace'='push')=>{
    if(!leave())return false;writeNavigation({...next,id:null},mode);pendingQuery.current=null;
    setDocument(null);setResult(null);setResourceId(next.resource);setFilters({...next.filters});filtersRef.current={...next.filters};setPage(next.page);setRetry(value=>value+1);return true;
  };
  const returnToList=()=>{
    const current=documentRef.current,nav=navigation.current,origin=window.document.activeElement,ownerScope=scope.current;
    if(!current||current.resource!==nav.resource)return;
    if(navigateList({...nav,id:null})&&scope.current===ownerScope&&sameInitialScope(ownerScope))setReturnFocus({id:current.id,token:{},origin,scope:ownerScope,resource:current.resource,filters:JSON.stringify(nav.filters),page:nav.page});
  };
  const changeFilters=(next:CmsFilters)=>{
    const qOnly=next.status===filtersRef.current.status&&next.sort===filtersRef.current.sort;
    if(qOnly&&composition.current&&!document&&!creating){pendingQuery.current=next;setFilters(next);filtersRef.current=next;return;}
    if(bulkProcessing.current||loggingOut.current||creatingDraft.current||saving.current||restoring.current||trashing.current||changingVisibility.current||uploading.current||composition.current||historyRestoring.current)return;
    try{cmsGridUrl({...navigation.current,id:null,filters:next,page:1});}catch{if(qOnly){pendingQuery.current=next;setFilters(next);filtersRef.current=next;setError('검색어를 줄여 주세요. 검색어는 400바이트까지 입력할 수 있습니다.');}return;}
    navigateList({...navigation.current,id:null,filters:next,page:1},qOnly?'replace':'push');
  };
  const endComposition=()=>{
    composition.current=false;setComposing(false);const query=pendingQuery.current;
    if(query&&!document&&!creating){pendingQuery.current=null;changeFilters(query);}
  };
  popHandler.current=(event)=>{
    const uri=window.location.pathname+window.location.search+window.location.hash;
    const meta=event.state?.__weactCmsGrid;
    if(historyRestoring.current){const expected=historyRestoring.current;historyRestoring.current=null;if(meta?.version===1&&meta.position===expected.position&&uri===expected.uri)return;replaceCurrent();return;}
    let next:CmsGridNavigation;
    try{if(window.location.pathname!=='/admin'||window.location.hash||meta?.version!==1||!Number.isSafeInteger(meta.position)||meta.position<0||knownPositions.current.get(meta.position)!==uri)throw new Error();next=parseCmsGridSearch(window.location.search,allowedIds);}catch{replaceCurrent();return;}
    const returning=documentRef.current,prior=navigation.current,origin=window.document.activeElement,ownerScope=scope.current;
    if(!leave()){
      const delta=position.current-meta.position;
      if(delta!==0){historyRestoring.current={position:position.current,uri:cmsGridUrl(navigation.current)};window.history.go(delta);}else replaceCurrent();return;
    }
    if(next.resource!==navigation.current.resource)setGridColumns({resource:next.resource,visibility:{...DEFAULT_GRID_COLUMNS}});
    if(returning&&scope.current===ownerScope&&sameInitialScope(ownerScope)&&!next.id&&next.resource===returning.resource&&next.resource===prior.resource&&next.page===prior.page&&JSON.stringify(next.filters)===JSON.stringify(prior.filters))setReturnFocus({id:returning.id,token:{},origin,scope:scope.current,resource:returning.resource,filters:JSON.stringify(next.filters),page:next.page});
    position.current=meta.position;navigation.current=next;pendingQuery.current=null;
    setResourceId(next.resource);setFilters({...next.filters});filtersRef.current={...next.filters};setPage(next.page);setResult(null);setDocument(null);setError(null);setRetry(value=>value+1);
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
      writeNavigation({...navigation.current,id:doc.id},'push');setCreating(null);setDocument(doc);setDirty(false);setLoading(false);setError(null);
    }finally{signal.removeEventListener('abort',abort);if(generation.current===initiated){creatingDraft.current=Math.max(0,creatingDraft.current-1);if(metadataMounted.current)setCreateBusy(creatingDraft.current>0);}}
  };
  const save=async(input:EditorSaveInput)=>{
    const payload={id:input.id,resource:input.resource,version:input.version,title:input.title,html:input.html,category:input.category,intent:input.intent,...(Object.hasOwn(input,'featuredMedia')?{featuredMedia:input.featuredMedia}:{})};
    const initiated=generation.current,owner=documentRef.current;
    if(owner?.editingScope==='save-only' && (input.intent!=='save' || Object.hasOwn(input,'featuredMedia') || input.id!==owner.id || input.resource!==owner.resource || input.version!==owner.version || input.category!==owner.category || !owner.operations.view || !owner.operations.edit || !owner.compatibility.editable || !['draft','publish'].includes(owner.status)))throw new EditorRequestError('FORBIDDEN');
    if(comparing.current || loggingOut.current || restoring.current || trashing.current || changingVisibility.current || document?.status==='trash')throw new EditorRequestError('FORBIDDEN');
    if(conflictBaseline&&missingConflictPhotos(input,conflictBaseline,mediaReceipts.current)>0)throw new EditorRequestError('UNSUPPORTED_CONTENT');
    saving.current=true;setSaveBusy(true);setRestoreNotice(null);setTrashNotice(null);setVisibilityNotice(null);
    try{
    const hash=JSON.stringify(payload);
    if(pending.current?.hash!==hash)pending.current={hash,id:crypto.randomUUID()};
    const mutationId=pending.current.id;
    const response=await fetch('/api/cms/save',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({...payload,mutationId})});
    if(!response.ok){const data=await response.json().catch(()=>null);throw new EditorRequestError(typeof data?.error?.code==='string'?data.error.code:'SOURCE_UNAVAILABLE');}
    const saved:EditorDocument=await response.json();
    if(owner?.editingScope==='save-only' && (!saved || saved.editingScope!=='save-only' || (['id','resource','source','sourceId','publicId','status','category','author','createdAt','publishedAt','publicUrl'] as const).some(key=>saved[key]!==owner[key]) || JSON.stringify(saved.featuredPhoto??null)!==JSON.stringify(owner.featuredPhoto??null)))throw new EditorRequestError('SOURCE_UNAVAILABLE');
    if(pending.current?.id===mutationId)pending.current=null;
    if(generation.current===initiated){active.current?.abort();setDocument(saved);setConflictBaseline(null);setConflictMediaNotice(null);setHistory(null);setHistoryBusy(false);setHistoryError(null);}
    return saved;
    }finally{if(generation.current===initiated){saving.current=false;setSaveBusy(false);}}
  };
  const publishLegacy=async()=>{
    const owner=documentRef.current,initiated=generation.current;
    if(!owner||legacyPublishing.current||owner.editingScope!=='save-only'||owner.source!=='domain'||owner.legacyDraftSaved!==true||owner.lifecycle?.publish!==true||!owner.operations.view||!owner.operations.edit||!owner.compatibility.editable||dirty||saving.current||composition.current||loggingOut.current)return;
    if(!window.confirm('저장된 글을 위액트 홈페이지에 공개할까요?'))return;
    legacyPublishing.current=true;setLegacyPublishBusy(true);setLegacyPublishError('');setLegacyPublishNotice('');
    try{
      await publishLegacyDocument(owner);
      if(generation.current!==initiated||documentRef.current!==owner)return;
      const controller=new AbortController(),latest=await read<EditorDocument>('detail?'+new URLSearchParams({resource:owner.resource,id:owner.id}),controller.signal);
      if(generation.current!==initiated||documentRef.current!==owner)return;
      if(latest.id!==owner.id||latest.resource!==owner.resource||latest.source!=='domain'||latest.legacyDraftSaved!==true||latest.lifecycle?.publish!==false)throw new EditorRequestError('SOURCE_UNAVAILABLE');
      setDocument(latest);setDirty(false);setLegacyPublishNotice('글을 공개했습니다.');
    }catch{if(generation.current===initiated&&documentRef.current===owner)setLegacyPublishError('글을 공개하지 못했습니다. 공개 가능한 본문과 사진 권한을 확인해 주세요.');}
    finally{legacyPublishing.current=false;if(metadataMounted.current)setLegacyPublishBusy(false);}
  };
  const conflictLatest=async(input:EditorSaveInput,signal:AbortSignal)=>{
    const owner=documentRef.current,initiated=generation.current;if(!owner||owner.id!==input.id||owner.resource!==input.resource||owner.version!==input.version||saving.current||restoring.current||trashing.current||changingVisibility.current||uploading.current||composition.current||loggingOut.current)throw new EditorRequestError('FORBIDDEN');
    const controller=new AbortController();conflictController.current?.abort();conflictController.current=controller;const abort=()=>controller.abort();signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
    try{const latest=await readConflictDocument(owner,controller.signal);if(owner.editingScope==='save-only' && latest.editingScope!=='save-only')throw new EditorRequestError('SOURCE_UNAVAILABLE');if(controller.signal.aborted||generation.current!==initiated||documentRef.current!==owner)throw new EditorRequestError('SOURCE_UNAVAILABLE');return latest;}finally{signal.removeEventListener('abort',abort);if(conflictController.current===controller)conflictController.current=null;}
  };
  const conflictRebase=(latest:EditorDocument)=>{const owner=documentRef.current;if(!owner||owner.editingScope==='save-only' && latest.editingScope!=='save-only'||latest.id!==owner.id||latest.resource!==owner.resource||latest.version===owner.version||saving.current||restoring.current||trashing.current||changingVisibility.current||uploading.current||composition.current||loggingOut.current)return;pending.current=null;active.current?.abort();setDocument(latest);setConflictBaseline(latest);setDirty(true);setHistory(null);setHistoryError(null);setHistoryBusy(false);};
  const restore=async(input:EditorRestoreInput,signal:AbortSignal)=>{
    if(documentRef.current?.editingScope==='save-only' || loggingOut.current || !document || !resourceId || input.id!==document.id || input.resource!==document.resource || input.version!==document.version || !['draft','publish'].includes(document.status) || !document.operations.edit || !document.compatibility.editable || !history?.canRestore || history.version!==document.version || saving.current || restoring.current || trashing.current || changingVisibility.current || uploading.current || composition.current)throw new EditorRequestError('FORBIDDEN');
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
    if(documentRef.current?.editingScope==='save-only' || loggingOut.current || !document || input.id!==document.id || input.resource!==document.resource || input.version!==document.version || document.operations.view!==true || document.trash?.[operation]!==true || (operation==='trash'?!['draft','publish'].includes(document.status):document.status!=='trash') || saving.current || restoring.current || trashing.current || changingVisibility.current || uploading.current || composition.current)throw new EditorRequestError('FORBIDDEN');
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
    if(documentRef.current?.editingScope==='save-only' || loggingOut.current || !document || input.id!==document.id || input.resource!==document.resource || input.version!==document.version || document.operations.view!==true || document.visibility?.[input.intent]!==true || saving.current || restoring.current || trashing.current || changingVisibility.current || uploading.current || composition.current)throw new EditorRequestError('FORBIDDEN');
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
  const metadataAllowed=(input:Pick<LinkMetadataInput,'resource'|'id'|'version'>)=>{
    const current=documentRef.current;
    return !loggingOut.current && metadataMounted.current && !!current && current.source==='wordpress' && current.status!=='trash' && (current.editingScope!=='save-only' || ['draft','publish'].includes(current.status)) && current.id===input.id && current.resource===input.resource && current.resource===resourceId && current.version===input.version && current.operations.view===true && current.operations.edit===true && current.compatibility.editable===true && !saving.current && !restoring.current && !trashing.current && !changingVisibility.current && !uploading.current && !composition.current;
  };
  const metadataGeneration=generation.current;
  const requestMediaUpload=(input:{resource:string;id:string;version:string;mode:'photo'|'gallery'})=>{
    const allowed=()=>documentRef.current?.editingScope!=='save-only' && metadataGeneration===generation.current && metadataAllowed(input) && !bulkProcessing.current && !creatingDraft.current;
    if(!allowed())return false;
    return uploadPicker.current?.open(input,allowed)??false;
  };
  const linkMetadata=async(input:LinkMetadataInput,signal:AbortSignal)=>{
    if(metadataGeneration!==generation.current || !metadataAllowed(input))throw new EditorRequestError('FORBIDDEN');
    if(signal.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
    const initiated=generation.current,owner=documentRef.current,controller=new AbortController();metadataRequests.current.add(controller);
    const combined=AbortSignal.any([signal,controller.signal]);
    try{
      const result=await requestLinkMetadata(input,combined);
      if(combined.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
      if(documentRef.current?.editingScope!==owner?.editingScope || initiated!==generation.current || !metadataAllowed(input))throw new EditorRequestError('FORBIDDEN');
      return result;
    }finally{metadataRequests.current.delete(controller);}
  };
  const linkThumbnail=async(input:LinkThumbnailInput,signal:AbortSignal)=>{
    if(documentRef.current?.editingScope==='save-only' || metadataGeneration!==generation.current || !metadataAllowed(input))throw new EditorRequestError('FORBIDDEN');
    if(signal.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
    const initiated=generation.current,controller=new AbortController();metadataRequests.current.add(controller);
    const combined=AbortSignal.any([signal,controller.signal]);
    try{
      const result=await requestLinkThumbnail(input,combined);
      if(combined.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
      if(documentRef.current?.editingScope==='save-only' || initiated!==generation.current || !metadataAllowed(input))throw new EditorRequestError('FORBIDDEN');
      return result;
    }finally{metadataRequests.current.delete(controller);}
  };
  const previewScopeToken=useMemo(()=>({actorLabel,resources,initialResourceId,initialPage,initialDocument,initialFilters,initialPageNumber}),[actorLabel,resources,initialResourceId,initialPage,initialDocument,initialFilters,initialPageNumber]);
  const previewGeneration=generation.current;
  const previewAllowed=(input:PreviewRequest)=>{
    const current=documentRef.current;
    return !loggingOut.current && metadataMounted.current && !!current && current.source==='wordpress' && current.status!=='trash' && current.operations.view && current.id===input.id && current.resource===resourceId && current.resource===input.resource && current.version===input.version && !saving.current && !restoring.current && !trashing.current && !changingVisibility.current && !uploading.current && !composition.current;
  };
  const contentPreview=async(input:PreviewRequest,signal:AbortSignal)=>{
    if(previewGeneration!==generation.current || !previewAllowed(input))throw new EditorRequestError('FORBIDDEN');
    const initiated=generation.current,controller=new AbortController();metadataRequests.current.add(controller);
    const combined=AbortSignal.any([signal,controller.signal]);
    try{
      const result=await requestContentPreview(input,combined);
      if(combined.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
      if(initiated!==generation.current || !previewAllowed(input))throw new EditorRequestError('FORBIDDEN');
      return result;
    }finally{metadataRequests.current.delete(controller);}
  };
  const previewDenied=(status:401|403)=>{
    if(previewGeneration!==generation.current)return;
    generation.current++;active.current?.abort();abortMetadata();clearBulk();pending.current=null;
    setResult(null);setDocument(null);setHistory(null);setHistoryBusy(false);setHistoryError(null);setPhotoToInsert(null);setFeaturedToSelect(null);setGalleryToInsert(null);setInsertedTokens([]);setDirty(false);setLoading(false);
    setError(status===401?'로그인이 필요합니다.':'이 글을 열람할 권한이 없습니다.');
  };
  const previewEnabled=!!document && document.resource===resourceId && document.status!=='trash' && document.source==='wordpress' && document.operations.view;
  const metadataEnabled=!!document && document.resource===resourceId && document.status!=='trash' && (document.editingScope!=='save-only' || ['draft','publish'].includes(document.status)) && document.source==='wordpress' && document.operations.view && document.operations.edit && document.compatibility.editable && !saveBusy && !restoreBusy && !trashBusy && !visibilityBusy && !uploadBusy && !composing;
  const finishBulk=(snapshot:BulkPublicationResult,intent:BulkPublicationIntent)=>{
    const denial=snapshot.rows.find(row=>['AUTH_REQUIRED','FORBIDDEN','WRITE_DISABLED'].includes(row.errorCode??''));
    if(denial){clearBulk();setResult(null);setDocument(null);setError(denial.errorCode==='AUTH_REQUIRED'?'로그인이 필요합니다.':denial.errorCode==='WRITE_DISABLED'?'현재 상태 변경을 사용할 수 없습니다.':'현재 작업 권한이 없습니다. 자료를 다시 확인해 주세요.');return;}
    setBulkState({intent,snapshot});
  };
  const startBulk=async(intent:BulkPublicationIntent,targets:BulkPublicationTarget[])=>{
    if(!resource||resource.bulkPublication===false||resource.type!=='stories'||!resource.operations.view||!resource.operations.edit||!result||document||creating||loading||bulkOperation.current||bulkProcessing.current||loggingOut.current||saving.current||restoring.current||trashing.current||changingVisibility.current||uploading.current||composition.current)return;
    if(targets.length<1||targets.length>20||new Set(targets.map(row=>row.id)).size!==targets.length||targets.some(target=>!result.items.some(row=>row.id===target.id&&row.version===target.version&&row.title===target.title&&row.status===target.status&&row.resource===resource.id&&row.source==='wordpress'&&row.operations.view&&row.operations.edit&&(intent==='publish'?row.status==='draft':row.status==='publish'))))return;
    const initiated=++generation.current,controller=new AbortController();active.current?.abort();abortMetadata();bulkNetwork.current=controller;
    let operation:BulkPublicationController;
    try{operation=createBulkPublication({resource:resource.id,targets,intent,onProgress:snapshot=>{if(generation.current===initiated&&bulkOperation.current===operation&&!bulkNetwork.current?.signal.aborted)setBulkState({intent,snapshot});}});}
    catch{setError('선택한 글을 다시 확인해 주세요.');return;}
    bulkOperation.current=operation;bulkProcessing.current=true;setBulkBusy(true);setError(null);setBulkState({intent,snapshot:operation.snapshot()});
    try{const snapshot=await operation.run(controller.signal);if(generation.current===initiated&&bulkOperation.current===operation&&!controller.signal.aborted)finishBulk(snapshot,intent);}
    catch{if(generation.current===initiated&&bulkOperation.current===operation&&!controller.signal.aborted)finishBulk(operation.snapshot(),intent);}
    finally{if(generation.current===initiated&&bulkOperation.current===operation){bulkProcessing.current=false;setBulkBusy(false);}}
  };
  const retryBulk=async(id:string)=>{
    const operation=bulkOperation.current,state=bulkState;
    if(!operation||!state||state.snapshot.halted||bulkProcessing.current||loggingOut.current||composition.current||!state.snapshot.rows.some(row=>row.target.id===id&&row.state==='uncertain'))return;
    const initiated=generation.current,controller=new AbortController();bulkNetwork.current=controller;bulkProcessing.current=true;setBulkBusy(true);
    try{const snapshot=await operation.retry(id,controller.signal);if(generation.current===initiated&&bulkOperation.current===operation&&!controller.signal.aborted)finishBulk(snapshot,state.intent);}
    catch{if(generation.current===initiated&&bulkOperation.current===operation&&!controller.signal.aborted)finishBulk(operation.snapshot(),state.intent);}
    finally{if(generation.current===initiated&&bulkOperation.current===operation){bulkProcessing.current=false;setBulkBusy(false);}}
  };
  const dismissBulk=()=>{if(bulkProcessing.current)return;clearBulk();setResult(null);setRetry(value=>value+1);};
  const logout=async()=>{
    if(comparing.current || bulkProcessing.current || loggingOut.current || creatingDraft.current || saving.current || restoring.current || trashing.current || changingVisibility.current || uploading.current || composition.current)return;
    if(dirty && !window.confirm('저장하지 않은 변경이 있습니다. 저장하지 않고 로그아웃할까요?'))return;
    const initiated=generation.current,controller=new AbortController();logoutController.current=controller;loggingOut.current=true;setLogoutPending(true);setLogoutError(null);
    let completed=false;
    try{
      await requestLogout(controller.signal);
      if(controller.signal.aborted || !metadataMounted.current)return;
      completed=true;
      generation.current++;active.current?.abort();abortMetadata();navigateAfterLogout();
    }catch{if(!controller.signal.aborted && metadataMounted.current && generation.current===initiated)setLogoutError(LOGOUT_ERROR);}
    finally{if(metadataMounted.current && !completed && generation.current===initiated){loggingOut.current=false;setLogoutPending(false);}if(logoutController.current===controller)logoutController.current=null;}
  };
  // Callback closures carry the same native owner and actor generation as their producer.
  const selectionGeneration=generation.current,selectionScopeSnapshot=selectionScopeLive.current;
  const selectionAllowed=()=>{const current=documentRef.current,keys=Object.keys(selectionScopeSnapshot) as (keyof typeof selectionScopeSnapshot)[];return keys.every(key=>selectionScopeLive.current[key]===selectionScopeSnapshot[key]&&scope.current[key]===selectionScopeSnapshot[key])&&metadataMounted.current&&selectionHost.current?.isConnected===true&&!selectionHost.current.closest('[inert], [aria-disabled="true"]')&&generation.current===selectionGeneration&&current!==null&&document!==null&&current.id===document.id&&current.resource===document.resource&&current.version===document.version&&current.editingScope!=='save-only'&&current.operations.view&&current.operations.edit&&current.compatibility.editable&&!comparing.current&&!saving.current&&!restoring.current&&!trashing.current&&!changingVisibility.current&&!composition.current&&!loggingOut.current;};
  const acceptSelection=(assets:CmsMediaLibraryItem[],receipts?:readonly CmsMediaSelectionReceipt[],sourceTokens?:readonly string[])=>{
    const current=documentRef.current;if(!selectionAllowed()||!current)return false;
    if(receipts!==undefined){
      if(!Array.isArray(receipts)||receipts.length!==assets.length||receipts.length<1||receipts.length>20)return false;
      const accepted=receipts.map((receipt,index)=>validateCurrentMediaReceipt(receipt,assets[index],current));
      if(accepted.some(receipt=>receipt===null)||sourceTokens&&(sourceTokens.length!==accepted.length||accepted.some((receipt,index)=>receipt?.mutationId!==sourceTokens[index])))return false;
      const entries=new Map(mediaReceipts.current.filter(receipt=>receipt.documentVersion===current.version&&receipt.expiresAt>Date.now()).map(receipt=>[receipt.mutationId,receipt]));
      for(const receipt of accepted){if(!receipt)return false;const previous=entries.get(receipt.mutationId);if(previous&&JSON.stringify(previous.image)!==JSON.stringify(receipt.image))return false;entries.set(receipt.mutationId,receipt);}
      if(entries.size>20)return false;setMediaReceipts([...entries.values()]);
    }
    if(conflictBaseline&&assets.some(asset=>!conflictMediaAllowed(asset,conflictBaseline,mediaReceipts.current))){setConflictMediaNotice('이전 업로드 사진은 최신 글에 연결되어 있지 않습니다. 사진 목록에서 다시 선택해 주세요.');return false;}
    setConflictMediaNotice(null);return true;
  };
  const choosePhoto=(asset:CmsMediaLibraryItem,token:string,receipt?:CmsMediaSelectionReceipt)=>{if(acceptSelection([asset],receipt?[receipt]:undefined,receipt?[token]:undefined))setPhotoToInsert({asset,token,version:documentRef.current!.version});};
  const chooseFeatured=(asset:CmsMediaLibraryItem,token:string,receipt?:CmsMediaSelectionReceipt)=>{if(acceptSelection([asset],receipt?[receipt]:undefined))setFeaturedToSelect({asset,token,version:documentRef.current!.version});};
  const chooseGallery=(assets:CmsMediaLibraryItem[],token:string,sourceTokens?:string[],receipts?:CmsMediaSelectionReceipt[])=>{if(acceptSelection(assets,receipts,sourceTokens))setGalleryToInsert({assets,token,sourceTokens,version:documentRef.current!.version});};
  const saveOnly=document?.editingScope==='save-only';
  return <><p className="prototype-note" role="status">메뉴를 선택해 자료를 확인하세요.</p>
    <WorkspaceShell resources={resources} selectedResourceId={resourceId} actorLabel={actorLabel}
      onLogout={logout} logoutPending={logoutPending} logoutBlocked={conflictReadBusy || bulkBusy || saveBusy || restoreBusy || trashBusy || visibilityBusy || uploadBusy || composing || createBusy || legacyPublishBusy} logoutError={logoutError}
      onCompositionStartCapture={()=>{composition.current=true;setComposing(true);}} onCompositionEndCapture={endComposition}
      onSelect={id=>{if(allowedIds.includes(id))navigateList({resource:id,id:null,filters:{...DEFAULT_CMS_FILTERS},page:1});}}>
      {!resource?<p>열람할 수 있는 업무 메뉴가 없습니다.</p>:creating===resource.id && category?<WorkspacePanel resource={resource}><DraftCreateForm key={resource.id} resource={resource.id as EditorCreateInput['resource']} category={category} onCreate={create} onDirtyChange={setDirty} onCancel={()=>{if(leave())setCreating(null);}}/></WorkspacePanel>:document?<div ref={selectionHost} className="prototype-editor">
        <button type="button" className="button" onClick={returnToList}>{isFixedPageResource(resource)?'페이지 다시 확인':'목록으로'}</button>
        {document.editingScope==='save-only'&&document.source==='domain'&&document.legacyDraftSaved===true&&document.lifecycle?.publish===true&&<button type="button" className="button" disabled={legacyPublishBusy||dirty||saveBusy||composing||conflictReadBusy} onClick={()=>void publishLegacy()}>{legacyPublishBusy?'공개 중…':dirty?'저장 후 공개':'게시'}</button>}
        {legacyPublishError&&<p role="alert">{legacyPublishError}</p>}{legacyPublishNotice&&<p role="status">{legacyPublishNotice}</p>}
        {!saveOnly && <TrashActions key={'trash:'+document.resource+':'+document.id+':'+document.version} document={document} blocked={conflictReadBusy || saveBusy || restoreBusy || trashBusy || visibilityBusy || uploadBusy || composing} dirty={dirty} onAction={trashAction}/>}
        {trashNotice && <p role="status">{trashNotice}</p>}
        {document.status!=='trash' && <>
        {!saveOnly && <VisibilityActions key={'visibility:'+document.resource+':'+document.id+':'+document.version} document={document} blocked={conflictReadBusy || saveBusy || restoreBusy || trashBusy || visibilityBusy || uploadBusy || composing} dirty={dirty} onAction={visibilityAction}/>}
        {visibilityNotice && <p role="status">{visibilityNotice}</p>}
        <button type="button" className="button" disabled={conflictReadBusy || historyBusy || saveBusy || restoreBusy || trashBusy || visibilityBusy} onClick={revisions}>{historyBusy?'이력 불러오는 중…':'수정 이력'}</button>
        {historyError && <p role="alert">{historyError}</p>}
        {restoreNotice && <p role="status">{restoreNotice}</p>}
        {history && <RevisionHistory key={'history:'+document.resource+':'+document.id+':'+document.version} resource={document.resource} id={document.id} version={document.version} page={history} enabled={!saveOnly && ['draft','publish'].includes(document.status) && document.operations.edit && document.compatibility.editable} blocked={conflictReadBusy || saveBusy || restoreBusy || trashBusy || visibilityBusy || uploadBusy || composing} dirty={dirty} onRestore={restore} currentDocument={{id:document.id,resource:document.resource,version:document.version,title:document.title,html:document.html}}/>}
        {!saveOnly && <DocumentMedia key={document.resource+':'+document.id+':'+document.version} resource={document.resource} id={document.id} enabled={document.operations.edit && document.compatibility.editable && !conflictReadBusy && !restoreBusy && !trashBusy && !visibilityBusy} onInsert={choosePhoto} onFeatured={chooseFeatured} onInsertGallery={chooseGallery}/>}
        {!saveOnly && document.operations.edit && document.compatibility.editable && <PendingMediaUploads pickerRef={uploadPicker} key={'upload:'+document.resource+':'+document.id+':'+editorEpoch} resource={document.resource} id={document.id} version={document.version} enabled={!conflictReadBusy && !restoreBusy && !trashBusy && !visibilityBusy} onBusyChange={busy=>{uploading.current=busy;setUploadBusy(busy);}} insertedTokens={insertedTokens} onInsert={choosePhoto} onFeatured={chooseFeatured} onInsertGallery={chooseGallery}/>}
        {conflictMediaNotice&&<p role="alert">{conflictMediaNotice}</p>}
        <div data-revision-editor-lock inert={restoreBusy || trashBusy || visibilityBusy} onCompositionStartCapture={()=>{composition.current=true;setComposing(true);}} onCompositionEndCapture={endComposition}><BlogEditor currentMediaReceipts={currentMediaReceipts} onRequestMediaUpload={!saveOnly && metadataEnabled?requestMediaUpload:undefined} key={'editor:'+document.resource+':'+document.id+':'+editorEpoch} featuredToSelect={featuredToSelect} galleryToInsert={galleryToInsert} onFeaturedSelected={token=>setFeaturedToSelect(current=>current?.token===token?null:current)} onGalleryInserted={token=>{if(galleryToInsert?.token===token)setInsertedTokens(rows=>[...new Set([...rows,...(galleryToInsert.sourceTokens??[])])]);setGalleryToInsert(current=>current?.token===token?null:current);}} photoToInsert={photoToInsert} onPhotoInserted={token=>{setInsertedTokens(rows=>rows.includes(token)?rows:[...rows,token]);setPhotoToInsert(current=>current?.token===token?null:current);}} initialDocument={document} onConflictLatest={conflictLatest} onConflictRebase={conflictRebase} onConflictBusyChange={busy=>{comparing.current=busy;setConflictReadBusy(busy);}} onContentPreview={previewEnabled?contentPreview:undefined} onPreviewAuthorityDenied={previewDenied} previewScopeToken={previewScopeToken} onLinkMetadata={metadataEnabled?linkMetadata:undefined} onLinkThumbnail={!saveOnly && metadataEnabled?linkThumbnail:undefined} allowPublish={!saveOnly && document.lifecycle?.publish===true} onDirtyChange={setDirty} onSave={(!saveOnly || ['draft','publish'].includes(document.status)) && document.operations.view && document.operations.edit && document.compatibility.editable && !restoreBusy && !trashBusy && !visibilityBusy?save:undefined}/></div>
        </>}
      </div>:isFixedPageResource(resource)?<WorkspacePanel resource={resource}>
        {loading?<p role="status">안내 페이지를 불러오는 중…</p>:error?<p role="alert">{error}</p>:<p role="status">{result?.total===0?FIXED_PAGE_MISSING:result&&result.total>1?FIXED_PAGE_AMBIGUOUS:'안내 페이지를 확인해 주세요.'}</p>}
        <button type="button" className="button" disabled={loading||composing||logoutPending} onClick={()=>{if(leave())setRetry(n=>n+1);}}>다시 확인</button>
      </WorkspacePanel>:<WorkspacePanel resource={resource}>{bulkState&&<BulkPublicationStatus intent={bulkState.intent} snapshot={bulkState.snapshot} busy={bulkBusy} onRetry={id=>void retryBulk(id)} onDismiss={dismissBulk}/>}<ContentGrid resource={resource} result={result} loading={loading} error={error}
        returnFocus={gridReturnFocus}
        columnVisibility={gridColumns.resource===resource.id?gridColumns.visibility:DEFAULT_GRID_COLUMNS} onColumnVisibilityChange={visibility=>setGridColumns({resource:resource.id,visibility})}
        filters={filters} onFiltersChange={changeFilters} onPageChange={n=>{if(Number.isSafeInteger(n)&&n>=1&&n<=100000)navigateList({...navigation.current,id:null,page:n});}} onRetry={()=>{if(leave())setRetry(n=>n+1);}} onEdit={open} onCreate={category?startCreate:undefined} onBulkPublication={resource.type==='stories' && resource.bulkPublication!==false?(intent,targets)=>void startBulk(intent,targets):undefined} bulkBusy={bulkBusy||bulkState!==null}/></WorkspacePanel>}
    </WorkspaceShell></>;
}
