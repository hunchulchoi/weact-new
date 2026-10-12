import type {EditorDocument,StoryCategory} from '@/contracts/cms';
import {CATEGORIES,statusLabel} from '@/lib/editor/document';
const formatDate=(value:string|null)=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}):'미등록';
export function EditorMetadataFields({document,title,summary,category,disabled=false,dirty=false,onTitleChange,onSummaryChange,onCompositionStart,onCompositionEnd}:{document:EditorDocument;title:string;summary:string;category:StoryCategory|null;disabled?:boolean;dirty?:boolean;onTitleChange?:(value:string)=>void;onSummaryChange?:(value:string)=>void;onCompositionStart?:()=>void;onCompositionEnd?:()=>void}){
 return <section className="be-metadata" aria-label="기본 정보">
  <div className="be-metadata__heading"><div><h2>기본 정보</h2><p>글의 제목과 요약, 게시 정보를 확인하세요.</p></div><span className={'be-status be-metadata__badge'+(dirty?' be-metadata__badge--dirty':'')}>{statusLabel(document)}{dirty?' · 저장하지 않은 변경':''}</span></div>
  <div className="be-metadata__grid">
   <label className="be-metadata__wide">제목<input value={title} maxLength={document.id.startsWith('legacy:')?300:600} readOnly={!onTitleChange} disabled={disabled&&!!onTitleChange} onCompositionStart={onCompositionStart} onCompositionEnd={onCompositionEnd} onChange={event=>onTitleChange?.(event.target.value)}/></label>
   <label>분류<select value={category??''} disabled><option value={category??''}>{category?CATEGORIES[category]:'분류 없음'}</option></select></label>
   <label>게시 상태<input value={statusLabel(document)} readOnly/></label>
   {(onSummaryChange||document.summary!==undefined)&&<label className="be-metadata__wide">요약<textarea aria-label="요약" value={summary} rows={3} maxLength={16000} readOnly={!onSummaryChange} disabled={disabled&&!!onSummaryChange} placeholder="이 소식을 간단히 소개해 주세요." onCompositionStart={onCompositionStart} onCompositionEnd={onCompositionEnd} onChange={event=>onSummaryChange?.(event.target.value)}/><small>{onSummaryChange?'본문과 함께 초안으로 저장됩니다.':'저장된 요약입니다.'}</small></label>}
   <label>작성자<input value={document.author??'미등록'} readOnly/></label>
   <label>게시일<input value={formatDate(document.publishedAt)} readOnly/></label>
   <label>수정일<input value={formatDate(document.modifiedAt)} readOnly/></label>
   <label>사진 수<input value={`${document.legacyMediaReferences?.length??(document.featuredPhoto?1:0)}장`} readOnly/></label>
   {document.legacySourceUrl&&<label className="be-metadata__wide">원문 주소<input value={document.legacySourceUrl} readOnly/></label>}
  </div>
 </section>;
}
