'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {ANIMAL_NOTE_KEYS,ANIMAL_STATES,ANIMAL_PUBLIC_TABS,EMPTY_ANIMAL_FILTERS} from '@/contracts/domain-animals';
import type {DomainAnimalDetail,DomainAnimalFilters,DomainAnimalPage,DomainAnimalSummary} from '@/contracts/domain-animals';
import {EntryLogout} from './EntryLogout';
import {AnimalStateHistory} from './AnimalStateHistory';
import {AnimalPhotos} from './AnimalPhotos';
import {AnimalNameEditor} from './AnimalNameEditor';
import './animal-workspace.css';
import './animal-grid-columns.css';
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
export function AnimalWorkspace({actorLabel,initialPage,initialFilters=EMPTY_ANIMAL_FILTERS}:{actorLabel:string;initialPage:DomainAnimalPage;initialFilters?:DomainAnimalFilters}){
 const [visibleColumns,setVisibleColumns]=useState({species:true,modified:true}),[columnsExpanded,setColumnsExpanded]=useState(false);const columnsId=useId(),columnsToggle=useRef<HTMLButtonElement>(null);
 // Keep screen-local choices across filters/pages and detail/back; reset for a different actor.
 useEffect(()=>{setVisibleColumns({species:true,modified:true});setColumnsExpanded(false);},[actorLabel]);
 const [filters,setFilters]=useState<DomainAnimalFilters>({...initialFilters}),[query,setQuery]=useState(initialFilters.q),[page,setPage]=useState<DomainAnimalPage|null>(initialPage),[retry,setRetry]=useState(0);
 const [loading,setLoading]=useState(false),[error,setError]=useState<string|null>(null),[selected,setSelected]=useState<string|null>(null),[detail,setDetail]=useState<DomainAnimalDetail|null>(null),[detailLoading,setDetailLoading]=useState(false),[detailError,setDetailError]=useState<string|null>(null);
 const first=useRef(true),listGeneration=useRef(0),detailGeneration=useRef(0),listController=useRef<AbortController|null>(null),detailController=useRef<AbortController|null>(null),listStale=useRef(false);
 useEffect(()=>{if(first.current){first.current=false;return;}const generation=++listGeneration.current,controller=new AbortController();listController.current?.abort();listController.current=controller;detailController.current?.abort();detailGeneration.current++;setSelected(null);setDetail(null);setDetailError(null);setPage(null);setLoading(true);setError(null);
  request('/api/cms/animals?'+new URLSearchParams({...filters,offset:String(filters.offset)}),controller.signal).then(value=>{if(!controller.signal.aborted && generation===listGeneration.current){setPage(pageValue(value,filters.offset));listStale.current=false;}}).catch(error=>{if(!controller.signal.aborted && generation===listGeneration.current)setError(failure(error));}).finally(()=>{if(!controller.signal.aborted && generation===listGeneration.current)setLoading(false);});return()=>controller.abort();
 },[filters,retry]);
 useEffect(()=>()=>{listController.current?.abort();detailController.current?.abort();listGeneration.current++;detailGeneration.current++;},[]);
 async function open(id:string){
  if(!UUID.test(id))return;const generation=++detailGeneration.current,controller=new AbortController();detailController.current?.abort();detailController.current=controller;setSelected(id);setDetail(null);setDetailError(null);setDetailLoading(true);
  try{const value=await request('/api/cms/animals/'+id,controller.signal);if(!controller.signal.aborted && generation===detailGeneration.current)setDetail(detailValue(value,id));}
  catch(error){if(!controller.signal.aborted && generation===detailGeneration.current){const message=failure(error);setDetailError(message);if(message==='로그인이 필요합니다.' || message==='개체 자료를 열람할 권한이 없습니다.'){setPage(null);setError(message);}}}
  finally{if(!controller.signal.aborted && generation===detailGeneration.current)setDetailLoading(false);}
 }
 const back=()=>{detailController.current?.abort();detailGeneration.current++;setSelected(null);setDetail(null);setDetailError(null);setDetailLoading(false);if(listStale.current){setPage(null);setRetry(value=>value+1);}};
 const nameSaved=(saved:DomainAnimalDetail)=>{if(!detail || selected!==saved.id || detail.id!==saved.id || saved.version!==detail.version+1)return;detailController.current?.abort();detailGeneration.current++;setDetail(saved);setDetailError(null);listStale.current=true;};
 const denyHistory=(status:401|403)=>{detailController.current?.abort();listController.current?.abort();detailGeneration.current++;listGeneration.current++;setSelected(null);setDetail(null);setDetailError(null);setDetailLoading(false);setPage(null);setLoading(false);setError(status===401?'로그인이 필요합니다.':'개체 자료를 열람할 권한이 없습니다.');};
 return <div className="animal-workspace">
  <header className="animal-workspace__header"><a href="/" aria-label="위액트 홈페이지"><img src="/brand/weact-logo.svg" alt="WEACT" width={149} height={81}/></a><nav aria-label="관리 화면"><a href="/admin/dashboard">대시보드</a><a href="/admin/animals" aria-current="page">개체관리</a><a href="/admin">콘텐츠 관리</a></nav><div className="animal-workspace__actor"><span>{actorLabel}</span><EntryLogout/></div></header>
  <main id="main" className="animal-workspace__main"><h1>개체관리</h1><p className="animal-workspace__help">등록된 개체 자료를 확인합니다. 이름 수정은 현재 권한이 있을 때 제공되며 보호·입양·입양 신청·공개 상태는 각각 구분합니다.</p>
   {selected?<section aria-label="개체 상세"><button type="button" className="button" onClick={back}>목록으로</button>
    {detailLoading && <p role="status" aria-label="개체 상세 상태">개체 자료를 불러오는 중…</p>}
    {detailError && <div><p role="alert">{detailError}</p><button type="button" className="button" onClick={()=>void open(selected)}>다시 불러오기</button></div>}
    {detail && <><h2>{detail.name}</h2><AnimalNameEditor detail={detail} onSaved={nameSaved} onAuthorityDenied={denyHistory}/><dl className="animal-workspace__detail">
      <dt>개체 번호</dt><dd>{detail.id}</dd><dt>기록 버전</dt><dd>{detail.version}</dd><dt>종</dt><dd>{species(detail.species)}</dd><dt>성별</dt><dd>{{male:'수컷',female:'암컷',unknown:'미상'}[detail.sex]}</dd>
      {(['protection','adoption','application','publication'] as const).map(key=><div className="animal-workspace__pair" key={key}><dt>{filterLabels[key]}</dt><dd>{(labels[key] as Record<string,string>)[detail[key]]}</dd></div>)}
      {ANIMAL_NOTE_KEYS.map(key=><div className="animal-workspace__pair" key={key}><dt>{noteLabels[key]}</dt><dd className="animal-workspace__note">{detail.notes[key]??'등록된 내용이 없습니다.'}</dd></div>)}
    </dl>{detail.isPublic && <a className="button" href={'/?animal='+detail.id}>공개 페이지 보기</a>}<AnimalStateHistory key={detail.id+':'+detail.version} id={detail.id} version={detail.version} onAuthorityDenied={denyHistory}/><AnimalPhotos key={'photos:'+detail.id+':'+detail.version} id={detail.id} version={detail.version} onAuthorityDenied={denyHistory}/></>}
   </section>:<section aria-label="개체 목록">
    <form aria-label="개체 이름 검색" className="animal-workspace__search" onSubmit={event=>{event.preventDefault();setFilters(current=>({...current,q:query.trim(),offset:0}));}}><label htmlFor="animal-name-search">이름 검색</label><input id="animal-name-search" type="search" maxLength={120} value={query} onChange={event=>setQuery(event.target.value)}/><button type="submit" className="button">검색</button></form>
    <div className="animal-workspace__filters">{(['protection','adoption','application','publication','publicTab'] as const).map(key=><label key={key}>{filterLabels[key]}<select value={filters[key]} onChange={event=>setFilters(current=>({...current,[key]:event.target.value,offset:0}))}><option value="">전체</option>{Object.entries(labels[key]).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>)}</div>
    <div className="animal-grid__columns"><button ref={columnsToggle} type="button" className="button animal-grid__columns-toggle" aria-expanded={columnsExpanded} aria-controls={columnsId} onClick={()=>setColumnsExpanded(value=>!value)}>표시할 열</button>
     <fieldset id={columnsId} className="animal-grid__columns-options" hidden={!columnsExpanded} onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();setColumnsExpanded(false);columnsToggle.current?.focus();}}}><legend>표시할 열</legend>{([{id:'species',label:'종'},{id:'modified',label:'수정일'}] as const).map(({id,label})=><label key={id}><input type="checkbox" checked={visibleColumns[id]} onChange={event=>{const checked=event.target.checked;setVisibleColumns(current=>({...current,[id]:checked}));}}/>{label}</label>)}</fieldset>
    </div>
    {filters.publicTab && <p className="animal-workspace__help">선택한 공개 목록에 속하는 개체를 이름순으로 확인합니다.</p>}
    {loading && <p role="status" aria-label="개체 목록 상태">개체 자료를 불러오는 중…</p>}
    {error && <div><p role="alert">{error}</p><button type="button" className="button" onClick={()=>setRetry(value=>value+1)}>다시 불러오기</button></div>}
    {page && <><p className="animal-workspace__count">총 {page.total}마리 · {Math.floor(page.offset/24)+1}페이지</p>{page.items.length===0?<p role="status">조건에 맞는 개체가 없습니다.</p>:<table className="animal-workspace__table" aria-label="개체 목록"><thead><tr>{['이름',...(visibleColumns.species?['종']:[]),'보호 상태','입양 상태','입양 신청 상태','공개 상태',...(visibleColumns.modified?['수정일']:[]),'상세'].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead><tbody>{page.items.map(row=><tr key={row.id}><td data-label="이름">{row.name}</td>{visibleColumns.species && <td data-label="종">{species(row.species)}</td>}<td data-label="보호 상태">{labels.protection[row.protection]}</td><td data-label="입양 상태">{labels.adoption[row.adoption]}</td><td data-label="입양 신청 상태">{labels.application[row.application]}</td><td data-label="공개 상태">{labels.publication[row.publication]}</td>{visibleColumns.modified && <td data-label="수정일">{modified(row.updatedAt)}</td>}<td><button type="button" className="button" aria-label={row.name+' 상세 보기'} onClick={()=>void open(row.id)}>상세 보기</button></td></tr>)}</tbody></table>}
      <nav className="animal-workspace__pagination" aria-label="개체 목록 페이지"><button type="button" className="button" disabled={page.offset===0} onClick={()=>setFilters(current=>({...current,offset:Math.max(0,page.offset-24)}))}>이전 페이지</button><button type="button" className="button" disabled={!page.hasMore} onClick={()=>setFilters(current=>({...current,offset:page.offset+24}))}>다음 페이지</button></nav>
    </>}
   </section>}
  </main>
 </div>;
}
