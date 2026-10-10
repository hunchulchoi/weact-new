'use client';
import {useId,useLayoutEffect,useState} from 'react';
import type {EditorDocument} from '@/contracts/cms';
import type {RevisionDetail} from '@/contracts/cms-revisions';
import {compareRevisionText,type RevisionComparisonSegment,type RevisionTextComparison} from '@/lib/revision-comparison';
import './RevisionComparison.css';
export type RevisionComparisonCurrent=Pick<EditorDocument,'id'|'resource'|'version'|'title'|'html'>;
type Props={currentDocument:RevisionComparisonCurrent;revision:RevisionDetail};
function highlighted(segments:RevisionComparisonSegment[]){return segments.map((segment,index)=>segment.changed?<mark key={index}>{segment.text}</mark>:<span key={index}>{segment.text}</span>);}
/** Existing authorized receipts only. No requests, storage, HTML or mutations. */
export function RevisionComparison({currentDocument,revision}:Props){
 const heading=useId();
 const [opened,setOpened]=useState<{current:RevisionComparisonCurrent;revision:RevisionDetail;currentValue:RevisionComparisonCurrent;revisionValue:RevisionDetail;value:RevisionTextComparison|null}|null>(null);
 useLayoutEffect(()=>{setOpened(null);},[currentDocument,revision,currentDocument.id,currentDocument.resource,currentDocument.version,currentDocument.title,currentDocument.html,revision.contentId,revision.resource,revision.version,revision.revisionId,revision.revisionVersion,revision.title,revision.html]);
 const allowed=currentDocument.id===revision.contentId&&currentDocument.resource===revision.resource&&currentDocument.version===revision.version&&/^sha256:[a-f0-9]{64}$/.test(currentDocument.version)&&/^sha256:[a-f0-9]{64}$/.test(revision.revisionVersion);
 const currentMatches=opened&&(['id','resource','version','title','html'] as const).every(key=>opened.currentValue[key]===currentDocument[key]);
 const revisionMatches=opened&&(['contentId','resource','version','revisionId','revisionVersion','title','html'] as const).every(key=>opened.revisionValue[key]===revision[key]);
 const active=allowed&&opened?.current===currentDocument&&opened.revision===revision&&currentMatches&&revisionMatches?opened:null;
 if(!allowed)return null;
 function open(){const snapshot={current:currentDocument,revision,currentValue:{...currentDocument},revisionValue:{...revision}};try{setOpened({...snapshot,value:compareRevisionText(currentDocument,revision)});}catch{setOpened({...snapshot,value:null});}}
 return <div className="weact-revision-comparison">
  <button type="button" className="button" onClick={active?()=>setOpened(null):open} aria-expanded={Boolean(active)} aria-controls={heading}>{active?'비교 닫기':'현재 글과 비교'}</button>
  {active&&active.value===null&&<p role="alert">이 문서는 비교 화면으로 표시할 수 없습니다. 원문과 수정 이력은 그대로 유지됩니다.</p>}
  {active?.value&&<section id={heading} aria-label="현재 글과 수정 이력 비교">
   <h4>현재 저장된 글과 비교</h4><p>저장하지 않은 입력은 포함하지 않습니다. 사진·표 구조·서식은 비교하지 않습니다. 강조 표시는 추출한 텍스트의 차이입니다.</p>
   <p>{active.value.title.changed?'제목이 다릅니다.':'제목이 같습니다.'}</p><p>{active.value.body.changed?'본문 텍스트가 다릅니다.':'본문 텍스트가 같습니다.'}</p>
   {active.value.limited&&<p role="status">비교 표시를 각 500줄·128KiB까지 제한했습니다. 표시되지 않은 부분이 있으므로 전체 내용을 이 화면만으로 확인할 수 없습니다.</p>}
   <div className="weact-revision-comparison__columns">
    <div><h5>현재 저장된 글</h5><p className="weact-revision-comparison__title">{highlighted(active.value.title.currentSegments)}</p><pre>{highlighted(active.value.body.currentSegments)}</pre></div>
    <div><h5>선택한 수정 이력</h5><p className="weact-revision-comparison__title">{highlighted(active.value.title.historicalSegments)}</p><pre>{highlighted(active.value.body.historicalSegments)}</pre></div>
   </div>
  </section>}
 </div>;
}
