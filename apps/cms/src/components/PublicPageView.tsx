import {useId} from 'react';
import type {PublicPageReceipt} from '@/contracts/public-page';
import './public-page-view.css';

const KEYS=['page','version','title','summary','bodyText','publishedAt','modifiedAt','publication'] as const;
const PAGES=['about','volunteer','donate','stories'] as const;
const koreanDate=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
function date(value:unknown):value is string{
 return typeof value==='string'&&/^(?!0000)[0-9]{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)
  &&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().replace('.000Z','Z')===value;
}
function text(value:unknown,maxBytes:number,multiline=false):value is string{
 return typeof value==='string'&&value.isWellFormed()&&new TextEncoder().encode(value).byteLength<=maxBytes
  &&!(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value);
}
function valid(content:PublicPageReceipt):boolean{
 return !!content&&typeof content==='object'&&!Array.isArray(content)&&Object.getPrototypeOf(content)===Object.prototype
  &&Object.keys(content).length===KEYS.length&&KEYS.every(key=>Object.hasOwn(content,key))
  &&PAGES.includes(content.page)&&content.publication==='published'&&typeof content.version==='string'&&/^sha256:[a-f0-9]{64}$/.test(content.version)
  &&text(content.title,1200)&&content.title!==''&&text(content.summary,65536,true)&&text(content.bodyText,1048576,true)
  &&date(content.modifiedAt)&&(content.publishedAt===null||date(content.publishedAt)&&Date.parse(content.publishedAt)<=Date.now());
}
export type PublicPageViewProps={content:PublicPageReceipt};
/** Current validated public text only. Source/route retains publication authority. */
export function PublicPageView({content}:PublicPageViewProps){
 const heading=useId();
 if(!valid(content))return <p role="alert">공개된 페이지를 확인할 수 없습니다.</p>;
 return <article className="weact-public-page" aria-labelledby={heading}>
  <header className="weact-public-page__header">
   <h1 id={heading}>{content.title}</h1>
   {content.publishedAt!==null&&<dl className="weact-public-page__date">
    <dt>공개일</dt><dd><time dateTime={content.publishedAt}>{koreanDate.format(new Date(content.publishedAt))}</time><span>한국시간 (Asia/Seoul)</span></dd>
   </dl>}
   {content.summary!==''&&<p className="weact-public-page__summary">{content.summary}</p>}
  </header>
  <div className="weact-public-page__body">{content.bodyText}</div>
 </article>;
}
