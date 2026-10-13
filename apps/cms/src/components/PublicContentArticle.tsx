import {publicDisplayText,publicDisplaySummary,redundantSummary} from '@/lib/public-display-text';
import {useId} from 'react';
import type {PublicContent} from '@/contracts/public-content';
import {PublicArticlePhoto} from './PublicArticlePhoto';
import './public-content-article.css';

const LABELS={rescue:'구조 소식',animal_updates:'구조 동물 소식',press:'언론 보도',notice:'공지사항',report:'활동 보고'} as const;
const koreanDate=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
export type PublicContentArticleProps={content:PublicContent;showPhoto?:boolean};

/** Plain public receipt only. Routes and publication authority remain the source's responsibility. */
export function PublicContentArticle({content,showPhoto=false}:PublicContentArticleProps){
 const heading=useId();
 if(!content||content.publication!=='published'||content.textOnly!==true||!Object.hasOwn(LABELS,content.category)
  ||typeof content.title!=='string'||typeof content.summary!=='string'||typeof content.bodyText!=='string'
  ||!content.title.isWellFormed()||!content.summary.isWellFormed()||!content.bodyText.isWellFormed())return <p role="alert">공개된 글을 확인할 수 없습니다.</p>;
 const published=content.publishedAt===null?null:new Date(content.publishedAt);
 if(published!==null&&(typeof content.publishedAt!=='string'||! /^(?!0000)[0-9]{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(content.publishedAt)||!Number.isFinite(published.getTime())||published.toISOString().replace('.000Z','Z')!==content.publishedAt))return <p role="alert">공개된 글을 확인할 수 없습니다.</p>;
 const label=LABELS[content.category],back='/?view=stories&tab='+content.category;
 const paragraphs=content.bodyText.replace(/\r\n?/g,'\n').split('\n');
 return <section className="weact-public-content">
  <nav className="weact-public-content__navigation" aria-label="문서 이동"><a href={back}><span aria-hidden="true">←</span> 활동 소식으로 돌아가기</a></nav>
  <article className="weact-public-article" aria-labelledby={heading}>
   <header className="weact-public-article__header">
    <p className="weact-public-article__category">{label}</p>
    <h1 id={heading}>{content.title}</h1>
    <dl className="weact-public-article__date"><dt>공개일</dt><dd>{published===null?<span>날짜 미상</span>:<><time dateTime={content.publishedAt!}>{koreanDate.format(published)}</time><span className="weact-public-article__timezone">한국시간 (Asia/Seoul)</span></>}</dd></dl>
    {!redundantSummary(publicDisplaySummary(content.summary),content.bodyText)&&<p className="weact-public-article__summary">{publicDisplaySummary(content.summary)}</p>}
   </header>
   {showPhoto===true&&<PublicArticlePhoto publicId={content.publicId} documentVersion={content.version}/>}
   <p className="weact-public-article__note" role="note">{showPhoto===true?'글 사진은 공개 조건을 확인한 선택 사진 한 장만 표시합니다. 본문은 텍스트로 표시하며, 본문 전체 사진·갤러리·표·영상은 재현하지 않습니다.':'본문은 텍스트로 표시합니다. 사진과 영상은 이 화면에 표시하지 않습니다.'}</p>
   <div className="weact-public-article__body">{content.bodyText===''?<p className="weact-public-article__empty">등록된 본문이 없습니다.</p>:paragraphs.map((paragraph,index)=><p key={index}>{publicDisplayText(paragraph)}</p>)}</div>
  </article>
 </section>;
}
