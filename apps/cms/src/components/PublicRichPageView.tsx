import {useId} from 'react';
import type {PublicRichPageReceipt} from '@/contracts/public-rich-page';
import {publicRichPageValue} from '@/server/public-rich-page-value';
import {PublicRichBody} from './PublicRichBody';
import './public-rich-page-view.css';
const koreanDate=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
/** Server-rendered current rich receipt only. A failed boundary does not repair
 * HTML/media or borrow a previous text receipt. Native omission counts are not
 * implementation messages in the product UI.
 */
export function PublicRichPageView({content}:{content:PublicRichPageReceipt}){
 const heading=useId();let current:PublicRichPageReceipt;
 try{current=publicRichPageValue(content,content?.page);}catch{return <p role="alert">공개된 페이지를 확인할 수 없습니다.</p>;}
 return <article className="weact-public-rich-page" aria-labelledby={heading}>
  <header className="weact-public-rich-page__header"><h1 id={heading}>{current.title}</h1>
   {current.publishedAt!==null&&<dl className="weact-public-rich-page__date"><dt>공개일</dt><dd><time dateTime={current.publishedAt}>{koreanDate.format(new Date(current.publishedAt))}</time><span>한국시간 (Asia/Seoul)</span></dd></dl>}
   {current.summary!==''&&<p className="weact-public-rich-page__summary">{current.summary}</p>}
  </header>
  <PublicRichBody document={current.document}/>
 </article>;
}
