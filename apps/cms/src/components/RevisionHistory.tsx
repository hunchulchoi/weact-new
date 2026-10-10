'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import sanitizeHtml from 'sanitize-html';
import type {EditorRestoreInput,RevisionDetail,RevisionPage} from '@/contracts/cms-revisions';
import {EditorRequestError} from '@/lib/editor/request-error';
import './RevisionHistory.css';
import {RevisionComparison,type RevisionComparisonCurrent} from './RevisionComparison';
type Props={resource:string;id:string;version:string;page:RevisionPage;enabled:boolean;blocked:boolean;dirty:boolean;onRestore:(input:EditorRestoreInput,signal:AbortSignal)=>Promise<void>;currentDocument?:RevisionComparisonCurrent};
const FINGERPRINT=/^sha256:[a-f0-9]{64}$/;
const ERRORS:Record<string,string>={AUTH_REQUIRED:'세션이 만료되었습니다. 입력은 유지됩니다. 다시 로그인해 주세요.',FORBIDDEN:'복원할 권한이 없습니다. 현재 편집 내용은 유지됩니다.',NOT_FOUND:'수정 이력을 찾을 수 없습니다.',CONFLICT:'글이나 수정 이력이 변경되었습니다. 현재 입력을 유지했으니 최신 이력을 확인해 주세요.'};
function failure(cause:unknown){return cause instanceof EditorRequestError?ERRORS[cause.code]??'복원을 처리하지 못했습니다. 현재 입력을 유지했으니 다시 시도해 주세요.':'요청을 처리하지 못했습니다. 현재 입력을 유지했으니 다시 시도해 주세요.';}
function previewHtml(html:string){return sanitizeHtml(html,{allowedTags:['p','h2','h3','strong','em','u','s','br','ul','ol','li','blockquote','hr','div','span','figure','figcaption','table','thead','tbody','tr','td','th'],allowedAttributes:{td:['colspan','rowspan'],th:['colspan','rowspan']},allowedSchemes:[],disallowedTagsMode:'discard'});}
export function RevisionHistory({resource,id,version,page,enabled,blocked,dirty,onRestore,currentDocument}:Props){
 const [detail,setDetail]=useState<RevisionDetail|null>(null),[loading,setLoading]=useState(false),[restoring,setRestoring]=useState(false),[error,setError]=useState<string|null>(null);
 const active=useRef<AbortController|null>(null),sequence=useRef(0),mounted=useRef(true),busy=useRef(false),pending=useRef<{hash:string;mutationId:string}|null>(null);
 useLayoutEffect(()=>{mounted.current=true;sequence.current++;active.current?.abort();setDetail(null);setError(null);setLoading(false);setRestoring(false);busy.current=false;pending.current=null;return()=>{mounted.current=false;sequence.current++;active.current?.abort();};},[resource,id,version]);
 const row=detail?page.items.find(item=>item.id===detail.revisionId):null;
 const eligible=enabled && page.contentId===id && page.version===version && page.canRestore===true && row?.restorable===true && detail?.restorable===true && detail.version===version && row.revisionVersion===detail.revisionVersion;
 async function select(revisionId:number){
  if(busy.current)return;const selected=page.items.find(item=>item.id===revisionId);
  if(!selected?.revisionVersion || !FINGERPRINT.test(selected.revisionVersion))return;
  active.current?.abort();const controller=new AbortController();active.current=controller;const initiated=++sequence.current;
  setDetail(null);setLoading(true);setError(null);
  const current=()=>mounted.current && !controller.signal.aborted && sequence.current===initiated;
  try{
   const response=await fetch('/api/cms/revision?'+new URLSearchParams({resource,id,revisionId:String(revisionId)}),{cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal});
   if(!response.ok){const data=await response.json().catch(()=>null);throw new EditorRequestError(typeof data?.error?.code==='string'?data.error.code:'SOURCE_UNAVAILABLE');}
   const value:RevisionDetail=await response.json();
   if(value.contentId!==id || value.resource!==resource || value.revisionId!==revisionId || value.revisionVersion!==selected.revisionVersion || value.version!==version || !FINGERPRINT.test(value.version) || !FINGERPRINT.test(value.revisionVersion) || typeof value.title!=='string' || typeof value.html!=='string' || !['draft','publish'].includes(value.status) || !Number.isSafeInteger(value.featuredMediaId) || value.featuredMediaId<0 || !Number.isSafeInteger(value.photoCount) || value.photoCount<0 || typeof value.restorable!=='boolean')throw new EditorRequestError('CONFLICT');
   if(current())setDetail(value);
  }catch(e){if(current())setError(failure(e));}finally{if(current())setLoading(false);}
 }
 async function restore(){
  if(!eligible || blocked || busy.current || !detail)return;
  const confirmation='이 이력의 제목, 본문, 대표 사진으로 복원할까요? 현재 공개 상태와 발행일은 유지됩니다.'+(dirty?' 저장하지 않은 변경은 복원 내용으로 바뀝니다.':'');
  if(!window.confirm(confirmation))return;
  const input={id,resource,version,revisionId:detail.revisionId,revisionVersion:detail.revisionVersion};const hash=JSON.stringify(input);
  if(pending.current?.hash!==hash)pending.current={hash,mutationId:crypto.randomUUID()};
  active.current?.abort();const controller=new AbortController();active.current=controller;const initiated=++sequence.current;
  busy.current=true;setRestoring(true);setError(null);
  const current=()=>mounted.current && !controller.signal.aborted && sequence.current===initiated;
  try{await onRestore({...input,mutationId:pending.current.mutationId},controller.signal);}
  catch(e){if(current())setError(failure(e));}finally{if(current()){busy.current=false;setRestoring(false);}}
 }
 return <section className="weact-revisions" aria-label="수정 이력 목록"><h2>수정 이력</h2><p>복원하면 제목·본문·대표 사진이 바뀌며, 현재 공개 상태와 발행일은 유지됩니다. 사진은 미리보기에서 표시하지 않습니다.</p>
  {page.items.length?<ol>{page.items.map(item=><li key={item.id} data-revision-id={item.id}><strong>{item.title}</strong><span> · {item.modifiedAt?new Date(item.modifiedAt).toLocaleString('ko-KR'):'시간 정보 없음'}</span>{item.revisionVersion && <button type="button" className="button" disabled={restoring} aria-label={item.title+' 이력 보기'} aria-pressed={detail?.revisionId===item.id} onClick={()=>void select(item.id)}>이력 보기</button>}</li>)}</ol>:<p>저장된 수정 이력이 없습니다.</p>}
  {loading && <p role="status">이력 미리보기 불러오는 중…</p>}{error && <p role="alert">{error}</p>}
  {detail && <section className="weact-revision-preview" aria-label="수정 이력 미리보기"><h3>{detail.title}</h3><p>본문 사진 {detail.photoCount}장 · 대표 사진 {detail.featuredMediaId?'선택됨':'없음'}</p><article dangerouslySetInnerHTML={{__html:previewHtml(detail.html)}}/>
   {currentDocument&&currentDocument.id===id&&currentDocument.resource===resource&&currentDocument.version===version&&<RevisionComparison currentDocument={currentDocument} revision={detail}/>}
   <div className="weact-revisions__actions">{eligible && <button type="button" className="button" disabled={blocked || restoring} onClick={()=>void restore()}>{restoring && <span className="weact-revisions__spinner" aria-hidden="true"/>}{restoring?'복원 중…':'이 이력으로 복원'}</button>}<button type="button" className="button" disabled={restoring} onClick={()=>{active.current?.abort();sequence.current++;setDetail(null);setError(null);}}>미리보기 닫기</button></div>
   {blocked && eligible && <p role="status">저장·사진 업로드·문자 입력이 끝난 뒤 복원할 수 있습니다.</p>}
  </section>}
 </section>;
}
