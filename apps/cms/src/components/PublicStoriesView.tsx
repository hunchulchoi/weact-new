import {publicDisplayText,publicDisplaySummary} from '@/lib/public-display-text';
import {useId} from 'react';
import {publicPilotLink} from '@/lib/public-pilot-link';
import type {PublicStoriesPage,PublicStoriesItem,PublicStoriesCategory} from '@/contracts/public-stories';
import './public-stories-view.css';
import {PublicStoryPhoto} from './PublicStoryPhoto';
const LABELS={rescue:'구조 소식',animal_updates:'구조 동물 소식',press:'언론 보도',notice:'공지사항',report:'활동 보고'} as const;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const koreanDate=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
const pilotUrl=(category:PublicStoriesCategory,page:number)=>'/public/stories?'+new URLSearchParams({category,page:String(page)});
function date(value:unknown):value is string{
 return typeof value==='string'&&/^(?!0000)[0-9]{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().replace('.000Z','Z')===value;
}
function text(value:unknown,maxBytes:number,multiline=false):value is string{
 return typeof value==='string'&&value.isWellFormed()&&new TextEncoder().encode(value).byteLength<=maxBytes&&!(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value);
}
/** Source validation is authoritative; this view also refuses malformed public identities before linking. */
function valid(page:PublicStoriesPage):boolean{
 if(!page||!Object.hasOwn(LABELS,page.category)||!['gallery','feed','board'].includes(page.layout)||!Number.isSafeInteger(page.page)||page.page<1||page.page>10000||page.perPage!==24||typeof page.hasMore!=='boolean'||!Array.isArray(page.items)||page.items.length>24||(page.hasMore&&page.items.length!==24))return false;
 const ids=new Set<string>();return page.items.every(item=>{
  if(!item||typeof item.publicId!=='string'||item.publicId.length!==36||!UUID.test(item.publicId)||ids.has(item.publicId)||item.category!==page.category||item.kind!==(['notice','report'].includes(page.category)?page.category:'story')||item.publication!=='published'||item.textOnly!==true||typeof item.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(item.version)||!text(item.title,1200)||!text(item.summary,1200,true)||[...item.summary].length>300||!date(item.modifiedAt)||(item.publishedAt!==null&&(!date(item.publishedAt)||Date.parse(item.publishedAt)>Date.now())))return false;
  ids.add(item.publicId);return true;
 });
}
function PublishedDate({value}:{value:string|null}){return value===null?<span>날짜 미상</span>:<time dateTime={value}>{koreanDate.format(new Date(value))}</time>;}
function StoryCard({item,layout,pilotLinks}:{item:PublicStoriesItem;layout:'gallery'|'feed';pilotLinks:boolean}){
 const heading=useId();return <article aria-labelledby={heading} className="weact-public-stories__card">
  <PublicStoryPhoto publicId={item.publicId} documentVersion={item.version} variant={layout==='gallery'?'card_640':'card_320'} alt=""/>
  <div className="weact-public-stories__text"><p className="weact-public-stories__meta"><span>{LABELS[item.category]}</span><PublishedDate value={item.publishedAt}/></p>
  <h2 id={heading}><a href={pilotLinks===true?publicPilotLink('/?content='+item.publicId):'/?content='+item.publicId}>{publicDisplayText(item.title)}</a></h2>
  {publicDisplaySummary(item.summary)!==''&&<p className="weact-public-stories__summary">{publicDisplaySummary(item.summary)}</p>}
  </div>
 </article>;
}
export type PublicStoriesViewProps={page:PublicStoriesPage;pilotLinks?:boolean};
/** Pure public view. Ordered receipts, not timestamps or import IDs, determine row order. */
export function PublicStoriesView({page,pilotLinks=false}:PublicStoriesViewProps){
 if(!valid(page))return <p role="alert">활동 소식을 확인할 수 없습니다.</p>;
 const previous=page.page>1,next=page.hasMore&&page.page<10000;
 return <section className="weact-public-stories" aria-label="활동 소식">
  <header className="weact-public-stories__header"><h1>활동 소식</h1><p>게시일 · 한국시간 (Asia/Seoul)</p></header>
  <nav className="weact-public-stories__tabs" aria-label="소식 분류">{(Object.keys(LABELS) as PublicStoriesCategory[]).map(category=><a key={category} href={pilotUrl(category,1)} aria-current={category===page.category?'page':undefined}>{LABELS[category]}</a>)}</nav>
  {page.items.length===0?<p className="weact-public-stories__empty">새로운 활동 소식을 준비하고 있어요.</p>:page.layout==='board'?
   <table className="weact-public-stories__board"><caption>활동 소식 게시판</caption><colgroup><col className="weact-public-stories__number"/><col/><col className="weact-public-stories__category"/><col className="weact-public-stories__date"/></colgroup>
    <thead><tr><th scope="col">번호</th><th scope="col">제목</th><th scope="col">분류</th><th scope="col">게시일</th></tr></thead><tbody>{page.items.map((item,index)=><tr key={item.publicId}>
     <td>{(page.page-1)*24+index+1}</td><td><a href={pilotLinks===true?publicPilotLink('/?content='+item.publicId):'/?content='+item.publicId}>{publicDisplayText(item.title)}</a></td><td>{LABELS[item.category]}</td><td><PublishedDate value={item.publishedAt}/></td>
    </tr>)}</tbody>
   </table>:<div className={'weact-public-stories__'+page.layout}>{page.items.map(item=><StoryCard item={item} pilotLinks={pilotLinks===true} layout={page.layout==='gallery'?'gallery':'feed'} key={item.publicId}/>)}</div>}
  <nav className="weact-public-stories__pagination" aria-label="소식 페이지">
   {previous?<a href={pilotUrl(page.category,page.page-1)} aria-label="이전 페이지">이전 페이지</a>:<span aria-disabled="true">이전 페이지</span>}
   <span aria-current="page">{page.page} 페이지</span>
   {next?<a href={pilotUrl(page.category,page.page+1)} aria-label="다음 페이지">다음 페이지</a>:<span aria-disabled="true">다음 페이지</span>}
  </nav>
 </section>;
}
