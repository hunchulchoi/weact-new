'use client';
import {useEffect,useLayoutEffect,useId,useRef,useState} from 'react';
import {ANIMAL_NOTE_KEYS,ANIMAL_STATES,ANIMAL_PUBLIC_TABS,EMPTY_ANIMAL_FILTERS} from '@/contracts/domain-animals';
import type {DomainAnimalDetail,DomainAnimalFilters,DomainAnimalPage,DomainAnimalSummary} from '@/contracts/domain-animals';
import {animalGridUrl,parseAnimalGridSearch,type AnimalGridNavigation} from '@/lib/animal-grid-navigation';
import {EntryLogout} from './EntryLogout';
import {AnimalStateHistory} from './AnimalStateHistory';
import {AnimalPhotos} from './AnimalPhotos';
import {AnimalGridPhotos,AnimalGridPhotoCell} from './AnimalGridPhotos';
import {AnimalNameEditor} from './AnimalNameEditor';
import {AnimalStateEditor} from './AnimalStateEditor';
import {canChangeAnimalState} from '@/contracts/domain-animal-state';
import {MAX_ANIMAL_MUTATION_VERSION} from '@/contracts/domain-animal-mutation';
import './animal-workspace.css';
import './animal-grid-columns.css';
import {AnimalPublicLocation} from '@/components/AnimalPublicLocation';
import {AnimalFilterSummary} from './AnimalFilterSummary';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const labels={protection:{in_care:'보호 중',deceased:'사망'},adoption:{available:'입양 가능',adopted:'입양 완료'},application:{open:'접수 중',under_review:'심사 중',closed:'마감'},publication:{draft:'초안',published:'공개',hidden:'비공개',archived:'보관'},publicTab:{available:'가족을 기다려요',preparing:'입양 준비 중',adopted:'입양 완료',honorary:'명예의 전당'}};
const filterLabels={protection:'보호 상태',adoption:'입양 상태',application:'입양 신청 상태',publication:'공개 상태',publicTab:'공개 목록'} as const;
const noteLabels={breed:'품종',size:'크기',birthDate:'출생일',rescueDate:'구조일',rescueLocation:'구조 장소',rescueProject:'구조 프로젝트',health:'건강 상태',personality:'성격',care:'돌봄 안내',rescueBackground:'구조 이야기'};
function summary(value:unknown):value is DomainAnimalSummary{
 if(!value || typeof value!=='object')return false;const row=value as DomainAnimalSummary;
 return typeof row.id==='string' && UUID.test(row.id) && Number.isSafeInteger(row.version) && row.version>0 && typeof row.name==='string' && typeof row.species==='string' && ANIMAL_STATES.protection.includes(row.protection) && ANIMAL_STATES.adoption.includes(row.adoption) && ANIMAL_STATES.application.includes(row.application) && ANIMAL_STATES.publication.includes(row.publication) && typeof row.isPublic==='boolean' && (row.publicTab===null || ANIMAL_PUBLIC_TABS.includes(row.publicTab)) && row.canEdit===false && typeof row.updatedAt==='string';
}
function pageValue(value:unknown,offset:number):DomainAnimalPage{
 if(!value || typeof value!=='object')throw new Error();const page=value as DomainAnimalPage;
 if(!Array.isArray(page.items) || page.items.length>24 || !page.items.every(summary) || new Set(page.items.map(row=>row.id)).size!==page.items.length || page.offset!==offset || page.limit!==24 || !Number.isSafeInteger(page.total) || page.total<0 || typeof page.hasMore!=='boolean' || page.hasMore!==(offset+24<page.total))throw new Error();return page;
}
function detailValue(value:unknown,id:string):DomainAnimalDetail{
 if(!value || typeof value!=='object' || !summary({...value,canEdit:false}))throw new Error();const detail=value as DomainAnimalDetail;
 if(detail.id!==id || typeof detail.canEdit!=='boolean')throw new Error();
 if(!['male','female','unknown'].includes(detail.sex) || !detail.notes || typeof detail.notes!=='object' || !ANIMAL_NOTE_KEYS.every(key=>detail.notes[key]===null || typeof detail.notes[key]==='string'))throw new Error();return detail;
}
function species(value:string){return ({dog:'개',cat:'고양이',other:'기타'} as Record<string,string>)[value]??value;}
const MODIFIED_DATE=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
function modified(value:string){const date=new Date(value);return Number.isNaN(date.getTime())?'미상':<time dateTime={value}>{MODIFIED_DATE.format(date)}</time>;}
async function request(path:string,signal:AbortSignal):Promise<unknown>{
 const response=await fetch(path,{credentials:'same-origin',cache:'no-store',redirect:'error',signal});
 if(response.status!==200)throw new Error(response.status===401?'로그인이 필요합니다.':response.status===403?'개체 자료를 열람할 권한이 없습니다.':response.status===404?'개체 자료를 찾을 수 없습니다.':'개체 자료를 불러오지 못했습니다. 다시 시도해 주세요.');
 return response.json();
}
function failure(error:unknown){return error instanceof Error && ['로그인이 필요합니다.','개체 자료를 열람할 권한이 없습니다.','개체 자료를 찾을 수 없습니다.'].includes(error.message)?error.message:'개체 자료를 불러오지 못했습니다. 다시 시도해 주세요.';}
export function AnimalWorkspace({actorLabel,initialPage,initialFilters=EMPTY_ANIMAL_FILTERS,initialDetail=null,photosEnabled=true}:{actorLabel:string;initialPage:DomainAnimalPage;initialFilters?:DomainAnimalFilters;initialDetail?:DomainAnimalDetail|null;photosEnabled?:boolean}){
 const [visibleColumns,setVisibleColumns]=useState({species:true,modified:true}),[columnsExpanded,setColumnsExpanded]=useState(false);const columnsId=useId(),columnsToggle=useRef<HTMLButtonElement>(null);
 // Keep screen-local choices across filters/pages and detail/back; reset for a different actor.
 useEffect(()=>{setVisibleColumns({species:true,modified:true});setColumnsExpanded(false);},[actorLabel]);
 const [filters,setFilters]=useState<DomainAnimalFilters>({...initialFilters}),[query,setQuery]=useState(initialFilters.q),[page,setPage]=useState<DomainAnimalPage|null>(initialPage),[retry,setRetry]=useState(0);
 const [loading,setLoading]=useState(false),[error,setError]=useState<string|null>(null),[selected,setSelected]=useState<string|null>(initialDetail?.id??null),[detail,setDetail]=useState<DomainAnimalDetail|null>(initialDetail),[detailLoading,setDetailLoading]=useState(false),[detailError,setDetailError]=useState<string|null>(null);
 const focusIntent=useRef<{target:'detail'|'list';id:string;origin:Element|null}|null>(null),detailHeading=useRef<HTMLHeadingElement>(null),listRegion=useRef<HTMLElement>(null),rowButtons=useRef(new Map<string,HTMLButtonElement>());
 const first=useRef(true),listGeneration=useRef(0),detailGeneration=useRef(0),listController=useRef<AbortController|null>(null),detailController=useRef<AbortController|null>(null);
 const [scopeEpoch,setScopeEpoch]=useState(0),[nameSaving,setNameSaving]=useState(false),[composing,setComposing]=useState(false),[logoutBusy,setLogoutBusy]=useState(false);
 const [stateSaving,setStateSaving]=useState(false),[nameEdited,setNameEdited]=useState(false),[stateEdited,setStateEdited]=useState(false),[nameComposing,setNameComposing]=useState(false),[stateComposing,setStateComposing]=useState(false),[stateNotice,setStateNotice]=useState<string|null>(null);
 const nameBusy=useRef(false),nameDirty=useRef(false),stateBusy=useRef(false),stateDirty=useRef(false),composition=useRef(false),loggingOut=useRef(false);
 const navigation=useRef<AnimalGridNavigation>({filters:{...initialFilters},id:initialDetail?.id??null}),position=useRef(0),knownPositions=useRef(new Map<number,string>()),historyRestoring=useRef<{position:number;uri:string}|null>(null),popHandler=useRef<(event:PopStateEvent)=>void>(()=>{});
 const scope=useRef({actorLabel,initialPage,initialFilters,initialDetail});
 const metadataState=(at:number)=>({...((window.history.state&&typeof window.history.state==='object'&&!Array.isArray(window.history.state))?window.history.state:{}),__weactAnimalGrid:{version:1,position:at}});
 const replaceCurrent=()=>{const uri=animalGridUrl(navigation.current);window.history.replaceState(metadataState(position.current),'',uri);knownPositions.current.set(position.current,uri);};
 const writeNavigation=(next:AnimalGridNavigation)=>{
  const uri=animalGridUrl(next);parseAnimalGridSearch(uri.slice('/admin/animals'.length));
  for(const at of knownPositions.current.keys())if(at>position.current)knownPositions.current.delete(at);
  position.current++;window.history.pushState(metadataState(position.current),'',uri);knownPositions.current.set(position.current,uri);navigation.current=next;
 };
 const canLeave=(logout=false)=>{
  if(nameBusy.current||stateBusy.current||composition.current||loggingOut.current||historyRestoring.current)return false;
  return (!nameDirty.current&&!stateDirty.current)||window.confirm(logout?'저장하지 않은 개체 변경이 있습니다. 저장하지 않고 로그아웃할까요?':'저장하지 않은 개체 변경이 있습니다. 다른 화면으로 이동할까요?');
 };
 const invalidateDetail=()=>{
  focusIntent.current=null;
  detailController.current?.abort();detailGeneration.current++;nameBusy.current=false;nameDirty.current=false;composition.current=false;setNameSaving(false);setComposing(false);stateBusy.current=false;stateDirty.current=false;setStateSaving(false);setNameEdited(false);setStateEdited(false);setNameComposing(false);setStateComposing(false);setStateNotice(null);
  setSelected(null);setDetail(null);setDetailError(null);setDetailLoading(false);
 };
 useLayoutEffect(()=>{
  const old=scope.current;
  if(old.actorLabel!==actorLabel||old.initialPage!==initialPage||old.initialFilters!==initialFilters||old.initialDetail!==initialDetail){
   listController.current?.abort();listGeneration.current++;invalidateDetail();
   const actorChanged=old.actorLabel!==actorLabel,filtersChanged=old.initialFilters!==initialFilters;
   const freshDetail=(actorChanged||filtersChanged)&&old.initialDetail===initialDetail?null:initialDetail;
   const freshPage=(actorChanged||filtersChanged)&&old.initialPage===initialPage?null:initialPage;
   navigation.current={filters:{...initialFilters},id:freshDetail?.id??null};
   setFilters({...initialFilters});setQuery(initialFilters.q);setSelected(freshDetail?.id??null);setDetail(freshDetail);setPage(freshPage);setError(null);setLoading(false);
   loggingOut.current=false;setLogoutBusy(false);setScopeEpoch(value=>value+1);first.current=Boolean(freshDetail||freshPage);setRetry(value=>value+1);
  }
  scope.current={actorLabel,initialPage,initialFilters,initialDetail};position.current=0;knownPositions.current.clear();historyRestoring.current=null;replaceCurrent();
 },[actorLabel,initialPage,initialFilters,initialDetail]);
 // Focus belongs to an explicit transition, never an initial receipt or a refresh.
 useLayoutEffect(()=>{
  const intent=focusIntent.current;
  if(!intent)return;
  if(loggingOut.current||composition.current||nameBusy.current||stateBusy.current){focusIntent.current=null;return;}
  const ready=intent.target==='detail'?detail?.id===intent.id&&!detailLoading:!selected&&Boolean(page)&&!loading;
  if(!ready)return;
  focusIntent.current=null;
  const active=document.activeElement;
  // A user may start another interaction while the current authoritative read is pending.
  if(active&&active!==document.body&&active!==intent.origin)return;
  const target=intent.target==='detail'&&navigation.current.id===intent.id?detailHeading.current:intent.target==='list'&&navigation.current.id===null?(rowButtons.current.get(intent.id)??listRegion.current):null;
  if(target?.isConnected&&!target.closest('[inert], [aria-disabled="true"]')&&!target.matches(':disabled'))target.focus();
 },[detail,detailLoading,page,loading,selected,logoutBusy]);
 useEffect(()=>{const listener=(event:PopStateEvent)=>popHandler.current(event);window.addEventListener('popstate',listener);return()=>window.removeEventListener('popstate',listener);},[]);
 useEffect(()=>{
  if(first.current){first.current=false;return;}
  const nav=navigation.current,controller=new AbortController();listController.current?.abort();detailController.current?.abort();listController.current=controller;
  const listEpoch=++listGeneration.current,detailEpoch=++detailGeneration.current;
  if(nav.id)detailController.current=controller;
  setSelected(nav.id);setDetail(null);setDetailError(null);setError(null);setPage(null);setLoading(!nav.id);setDetailLoading(Boolean(nav.id));
  const current=()=>!controller.signal.aborted&&listGeneration.current===listEpoch&&detailGeneration.current===detailEpoch;
  const path=nav.id?'/api/cms/animals/'+nav.id:'/api/cms/animals?'+new URLSearchParams({...nav.filters,offset:String(nav.filters.offset)});
  request(path,controller.signal).then(value=>{if(current()){if(nav.id){setDetail(detailValue(value,nav.id));}else {setPage(pageValue(value,nav.filters.offset));}}})
   .catch(error=>{if(current()){const message=failure(error);if(nav.id)setDetailError(message);else setError(message);if(message==='로그인이 필요합니다.'||message==='개체 자료를 열람할 권한이 없습니다.')denyHistory(message==='로그인이 필요합니다.'?401:403);}})
   .finally(()=>{if(current()){setLoading(false);setDetailLoading(false);}});
  return()=>controller.abort();
 },[filters,retry]);
 useEffect(()=>()=>{focusIntent.current=null;rowButtons.current.clear();listController.current?.abort();detailController.current?.abort();listGeneration.current++;detailGeneration.current++;},[]);
 // State/page controls change the applied query scope without discarding unsubmitted input.
 const navigateList=(next:DomainAnimalFilters,preserveQuery=false)=>{
  if(!canLeave())return;
  try{animalGridUrl({filters:next,id:null});}catch{setError('검색어와 필터를 확인해 주세요. 검색어는 120자까지 입력할 수 있습니다.');return;}
  invalidateDetail();listController.current?.abort();listGeneration.current++;writeNavigation({filters:{...next},id:null});setFilters({...next});if(!preserveQuery)setQuery(next.q);setPage(null);setRetry(value=>value+1);
 };
 async function open(id:string){
  if(!UUID.test(id)||!canLeave())return;const origin=document.activeElement;invalidateDetail();listController.current?.abort();listGeneration.current++;
  const generation=++detailGeneration.current,controller=new AbortController();detailController.current=controller;setSelected(id);setDetailLoading(true);
  try{const value=await request('/api/cms/animals/'+id,controller.signal);if(!controller.signal.aborted&&generation===detailGeneration.current){const fresh=detailValue(value,id);writeNavigation({...navigation.current,id});focusIntent.current={target:'detail',id,origin};setDetail(fresh);}}
  catch(error){if(!controller.signal.aborted&&generation===detailGeneration.current){const message=failure(error);setDetailError(message);if(message==='로그인이 필요합니다.'||message==='개체 자료를 열람할 권한이 없습니다.'){setPage(null);setError(message);}}}
  finally{if(!controller.signal.aborted&&generation===detailGeneration.current)setDetailLoading(false);}
 }
 const back=()=>{if(!canLeave())return;const id=selected,origin=document.activeElement;invalidateDetail();if(id)focusIntent.current={target:'list',id,origin};writeNavigation({...navigation.current,id:null});setQuery(navigation.current.filters.q);setPage(null);setRetry(value=>value+1);};
 const gateEpoch=detailGeneration.current;
 const nameSaved=(saved:DomainAnimalDetail)=>{if(gateEpoch!==detailGeneration.current||!detail||selected!==saved.id||detail.id!==saved.id||saved.version!==detail.version+1)return;detailController.current?.abort();detailGeneration.current++;nameBusy.current=false;nameDirty.current=false;stateBusy.current=false;stateDirty.current=false;setNameSaving(false);setStateSaving(false);setNameEdited(false);setStateEdited(false);setDetail(saved);setDetailError(null);};
 const stateRebase=(latest:DomainAnimalDetail,baseline:DomainAnimalDetail)=>{
  if(gateEpoch!==detailGeneration.current||!detail||selected!==latest.id||detail.id!==latest.id||JSON.stringify(detail)!==JSON.stringify(baseline)||latest.version<=detail.version||latest.version>MAX_ANIMAL_MUTATION_VERSION||nameBusy.current||nameDirty.current||composition.current||loggingOut.current||stateBusy.current||historyRestoring.current||detailHeading.current?.closest('[inert], [aria-disabled="true"]')||(!canChangeAnimalState(latest.canChangeState,'adoption')&&!canChangeAnimalState(latest.canChangeState,'application')))return false;
  detailController.current?.abort();detailGeneration.current++;setDetail(latest);setDetailError(null);setStateNotice(null);return true;
 };
 const stateSaved=(saved:DomainAnimalDetail)=>{if(gateEpoch!==detailGeneration.current||!detail||selected!==saved.id||detail.id!==saved.id||saved.version!==detail.version+1)return;nameSaved(saved);setStateNotice('상태를 저장했습니다.');};
 const denyHistory=(status:401|403)=>{invalidateDetail();listController.current?.abort();listGeneration.current++;setPage(null);setLoading(false);setError(status===401?'로그인이 필요합니다.':'개체 자료를 열람할 권한이 없습니다.');};
 popHandler.current=(event)=>{
  const uri=window.location.pathname+window.location.search+window.location.hash,meta=event.state?.__weactAnimalGrid;
  if(historyRestoring.current){const expected=historyRestoring.current;historyRestoring.current=null;if(meta?.version===1&&meta.position===expected.position&&uri===expected.uri)return;replaceCurrent();return;}
  let next:AnimalGridNavigation;
  try{if(window.location.pathname!=='/admin/animals'||window.location.hash||meta?.version!==1||!Number.isSafeInteger(meta.position)||meta.position<0||knownPositions.current.get(meta.position)!==uri)throw new Error();next=parseAnimalGridSearch(window.location.search);}catch{replaceCurrent();return;}
  if(!canLeave()){
   const delta=position.current-meta.position;
   if(delta!==0){historyRestoring.current={position:position.current,uri:animalGridUrl(navigation.current)};window.history.go(delta);}else replaceCurrent();return;
  }
  invalidateDetail();listController.current?.abort();listGeneration.current++;position.current=meta.position;navigation.current=next;
  setFilters({...next.filters});setQuery(next.filters.q);setPage(null);setError(null);setSelected(next.id);setRetry(value=>value+1);
 };
 const guardLink=(event:React.MouseEvent)=>{if((event.target as Element).closest('a')&&!canLeave())event.preventDefault();};
 const filterEpoch=listGeneration.current;
 const animalTable=page&&<table className="animal-workspace__table" aria-label="개체 목록"><thead><tr>{['이름',...(photosEnabled?['사진']:[]),...(visibleColumns.species?['종']:[]),'보호 상태','입양 상태','입양 신청 상태','공개 상태','공개 위치',...(visibleColumns.modified?['수정일']:[]),'상세'].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{page.items.map(row=><tr key={row.id}><td data-label="이름">{row.name}</td>{photosEnabled&&<td data-label="사진" className="animal-grid-photo-cell"><AnimalGridPhotoCell id={row.id} version={row.version} name={row.name}/></td>}{visibleColumns.species && <td data-label="종">{species(row.species)}</td>}<td data-label="보호 상태">{labels.protection[row.protection]}</td><td data-label="입양 상태">{labels.adoption[row.adoption]}</td><td data-label="입양 신청 상태">{labels.application[row.application]}</td><td data-label="공개 상태">{labels.publication[row.publication]}</td><td data-label="공개 위치"><AnimalPublicLocation animal={row} name={row.name}/></td>{visibleColumns.modified && <td data-label="수정일">{modified(row.updatedAt)}</td>}<td><button type="button" className="button" ref={node=>{if(node)rowButtons.current.set(row.id,node);else rowButtons.current.delete(row.id);}} aria-label={row.name+' 상세 보기'} onClick={()=>void open(row.id)}>상세 보기</button></td></tr>)}</tbody></table>;
 return <div className="animal-workspace">
  <header className="animal-workspace__header" onClickCapture={guardLink}><a href="/" aria-label="위액트 홈페이지"><img src="/brand/weact-logo.svg" alt="WEACT" width={149} height={81}/></a><nav aria-label="관리 화면"><a href="/admin/dashboard">대시보드</a><a href="/admin/animals" aria-current="page">개체관리</a><a href="/admin">콘텐츠 관리</a></nav><div className="animal-workspace__actor"><span>{actorLabel}</span><EntryLogout key={scopeEpoch} blocked={nameSaving||stateSaving||composing} onBeforeLogout={()=>canLeave(true)} onBusyChange={busy=>{if(busy)focusIntent.current=null;loggingOut.current=busy;setLogoutBusy(busy);}}/></div></header>
  <main id="main" className="animal-workspace__main" inert={logoutBusy} onClickCapture={guardLink} onCompositionStartCapture={()=>{composition.current=true;setComposing(true);}} onCompositionEndCapture={()=>{composition.current=false;setComposing(false);}}><h1>개체관리</h1><p className="animal-workspace__help">등록된 개체 자료를 확인합니다. 이름 수정은 현재 권한이 있을 때 제공되며 보호·입양·입양 신청·공개 상태는 각각 구분합니다.</p>
   {selected?<section aria-label="개체 상세"><button type="button" className="button" onClick={back}>목록으로</button>
    {detailLoading && <p role="status" aria-label="개체 상세 상태">개체 자료를 불러오는 중…</p>}
    {detailError && <div><p role="alert">{detailError}</p><button type="button" className="button" onClick={()=>void open(selected)}>다시 불러오기</button></div>}
    {detail && <><h2 ref={detailHeading} tabIndex={-1}>{detail.name}</h2><AnimalNameEditor key={scopeEpoch+':'+detail.id} detail={detail} blocked={logoutBusy||stateSaving||stateEdited||stateComposing} onSaved={nameSaved} onAuthorityDenied={denyHistory} onBusyChange={busy=>{if(gateEpoch===detailGeneration.current){nameBusy.current=busy;setNameSaving(busy);}}} onDirtyChange={dirty=>{if(gateEpoch===detailGeneration.current){nameDirty.current=dirty;setNameEdited(dirty);}}} onCompositionChange={active=>{if(gateEpoch===detailGeneration.current){composition.current=active;setComposing(active);setNameComposing(active);}}}/><AnimalStateEditor key={scopeEpoch+':state:'+detail.id} detail={detail} scopeKey={String(scopeEpoch)} blocked={logoutBusy||nameSaving||nameEdited||nameComposing} onSaved={stateSaved} onRebase={stateRebase} onAuthorityDenied={denyHistory} onBusyChange={busy=>{if(gateEpoch===detailGeneration.current){stateBusy.current=busy;setStateSaving(busy);}}} onDirtyChange={dirty=>{if(gateEpoch===detailGeneration.current){stateDirty.current=dirty;setStateEdited(dirty);}}} onCompositionChange={active=>{if(gateEpoch===detailGeneration.current){composition.current=active;setComposing(active);setStateComposing(active);}}}/>{stateNotice&&<p role="status">{stateNotice}</p>}<dl className="animal-workspace__detail">
      <dt>개체 번호</dt><dd>{detail.id}</dd><dt>기록 버전</dt><dd>{detail.version}</dd><dt>종</dt><dd>{species(detail.species)}</dd><dt>성별</dt><dd>{{male:'수컷',female:'암컷',unknown:'미상'}[detail.sex]}</dd>
      {(['protection','adoption','application','publication'] as const).map(key=><div className="animal-workspace__pair" key={key}><dt>{filterLabels[key]}</dt><dd>{(labels[key] as Record<string,string>)[detail[key]]}</dd></div>)}
      <dt>공개 위치</dt><dd><AnimalPublicLocation animal={detail}/></dd>
      {ANIMAL_NOTE_KEYS.map(key=><div className="animal-workspace__pair" key={key}><dt>{noteLabels[key]}</dt><dd className="animal-workspace__note">{detail.notes[key]??'등록된 내용이 없습니다.'}</dd></div>)}
    </dl><AnimalStateHistory key={detail.id+':'+detail.version} id={detail.id} version={detail.version} onAuthorityDenied={denyHistory}/>{photosEnabled&&<AnimalPhotos key={'photos:'+detail.id+':'+detail.version} id={detail.id} version={detail.version} onAuthorityDenied={denyHistory}/>}</>}
   </section>:<section ref={listRegion} tabIndex={-1} aria-label="개체 목록">
    <p className="animal-workspace__help">개체관리에는 초안·비공개 개체도 포함됩니다. 공개 위치는 홈페이지 입양 목록의 분류입니다.</p>
    <form aria-label="개체 이름 검색" className="animal-workspace__search" onSubmit={event=>{event.preventDefault();navigateList({...filters,q:query,offset:0});}}><label htmlFor="animal-name-search">이름 검색</label><input id="animal-name-search" type="search" maxLength={240} value={query} onChange={event=>setQuery(event.target.value)}/><button type="submit" className="button">검색</button></form>
    <div className="animal-workspace__filters">{(['protection','adoption','application','publication','publicTab'] as const).map(key=><label key={key}>{filterLabels[key]}<select value={filters[key]} onChange={event=>navigateList({...filters,[key]:event.target.value,offset:0},true)}><option value="">전체</option>{Object.entries(labels[key]).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>)}</div>
    <AnimalFilterSummary filters={filters} disabled={logoutBusy||nameSaving||stateSaving||composing} onChange={(next,removed)=>{
     if(filterEpoch!==listGeneration.current||navigation.current.id!==null||loggingOut.current)return;
     const draft=query,restoreFocus=document.activeElement?.hasAttribute('data-animal-filter-action'),before=listGeneration.current;
     navigateList(next);if(before===listGeneration.current)return;
     if(removed!==null&&removed!=='q')setQuery(draft);
     if(restoreFocus)document.getElementById('animal-name-search')?.focus();
    }}/>
    <div className="animal-grid__columns"><button ref={columnsToggle} type="button" className="button animal-grid__columns-toggle" aria-expanded={columnsExpanded} aria-controls={columnsId} onClick={()=>setColumnsExpanded(value=>!value)}>표시할 열</button>
     <fieldset id={columnsId} className="animal-grid__columns-options" hidden={!columnsExpanded} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();setColumnsExpanded(false);columnsToggle.current?.focus();}}}><legend>표시할 열</legend>{([{id:'species',label:'종'},{id:'modified',label:'수정일'}] as const).map(({id,label})=><label key={id}><input type="checkbox" checked={visibleColumns[id]} onChange={event=>{const checked=event.target.checked;setVisibleColumns(current=>({...current,[id]:checked}));}}/>{label}</label>)}</fieldset>
    </div>
    {filters.publicTab && <p className="animal-workspace__help">선택한 공개 목록에 속하는 개체를 이름순으로 확인합니다.</p>}
    {loading && <p role="status" aria-label="개체 목록 상태">개체 자료를 불러오는 중…</p>}
    {error && <div><p role="alert">{error}</p><button type="button" className="button" onClick={()=>{if(canLeave())setRetry(value=>value+1);}}>다시 불러오기</button></div>}
    {page && <><p className="animal-workspace__count">총 {page.total}마리 · {Math.floor(page.offset/24)+1}페이지</p>{page.items.length===0?<p role="status">조건에 맞는 개체가 없습니다.</p>:photosEnabled?<AnimalGridPhotos owners={page.items.map(({id,version})=>({id,version}))} scopeKey={scopeEpoch+':'+listGeneration.current} onAuthorityDenied={denyHistory}>{animalTable}</AnimalGridPhotos>:animalTable}
      <nav className="animal-workspace__pagination" aria-label="개체 목록 페이지"><button type="button" className="button" disabled={page.offset===0} onClick={()=>navigateList({...filters,offset:Math.max(0,page.offset-24)},true)}>이전 페이지</button><button type="button" className="button" disabled={!page.hasMore} onClick={()=>navigateList({...filters,offset:page.offset+24},true)}>다음 페이지</button></nav>
    </>}
   </section>}
  </main>
 </div>;
}
