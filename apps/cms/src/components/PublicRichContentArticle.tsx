import {publicDisplayText,publicDisplaySummary,redundantSummary,richDocumentText} from '@/lib/public-display-text';
import {PublicStoryBodyPhoto} from './PublicStoryBodyPhoto';
import type {LegacyStoryPhotoPlacement} from '../contracts/legacy-story-photo';
import {useId} from 'react';
import type {PublicRichContentReceipt} from '@/contracts/public-rich-content';
import {publicRichContentValue} from '@/server/public-rich-content-value';
import {PublicRichBody} from './PublicRichBody';
import {PublicArticlePhoto} from './PublicArticlePhoto';
import './public-rich-content-article.css';
const LABELS={rescue:'구조 소식',animal_updates:'구조 동물 소식',press:'언론 보도',notice:'공지사항',report:'활동 보고'} as const;
const KINDS={story:'활동 소식',notice:'공지사항',report:'활동 보고'} as const;
const koreanDate=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
/** Current public receipt; each photo uses a separate version-bound publication check. */
export function PublicRichContentArticle({content,showPhoto=false,inlinePhotos=[],ownedPhotos=[]}:{content:PublicRichContentReceipt;showPhoto?:boolean;inlinePhotos?:LegacyStoryPhotoPlacement[];ownedPhotos?:{ordinal:number;before:number;alt:string;caption:string}[]}){
 const heading=useId();let current:PublicRichContentReceipt;
 try{current=publicRichContentValue(content,content?.publicId);}catch{return <p role="alert">공개된 글을 확인할 수 없습니다.</p>;}
 const back='/public/stories?'+new URLSearchParams({category:current.category,page:'1'});
 return <section className="weact-public-rich-content">
  <nav className="weact-public-rich-content__navigation" aria-label="문서 이동"><a href={back}><span aria-hidden="true">←</span> 활동 소식으로 돌아가기</a></nav>
  <article className="weact-public-rich-article" aria-labelledby={heading}>
   <header className="weact-public-rich-article__header"><p className="weact-public-rich-article__category">{LABELS[current.category]}</p><h1 id={heading}>{publicDisplayText(current.title)}</h1>
    <dl className="weact-public-rich-article__meta"><div><dt>문서 구분</dt><dd>{KINDS[current.kind]}</dd></div><div><dt>공개일</dt><dd>{current.publishedAt===null?<span>날짜 미상</span>:<><time dateTime={current.publishedAt}>{koreanDate.format(new Date(current.publishedAt))}</time><span>한국시간 (Asia/Seoul)</span></>}</dd></div></dl>
    {!redundantSummary(publicDisplaySummary(current.summary),richDocumentText(current.document))&&<p className="weact-public-rich-article__summary">{publicDisplaySummary(current.summary)}</p>}
   </header>
   {showPhoto===true&&inlinePhotos.length===0&&<PublicArticlePhoto publicId={current.publicId} documentVersion={current.version}/>}
   <PublicRichBody document={current.document} beforeBlock={index=><>{ownedPhotos.filter(p=>p.before===index).map(photo=><figure key={'owned:'+photo.ordinal}><img src={'/public/owned-photos/'+current.publicId+'?'+new URLSearchParams({ordinal:String(photo.ordinal),version:current.version})} alt={photo.alt} loading="lazy" style={{maxWidth:'100%',height:'auto'}}/>{photo.caption&&<figcaption>{photo.caption}</figcaption>}</figure>)}{inlinePhotos.filter(p=>p.before===index).map((photo,i)=><PublicStoryBodyPhoto key={photo.ordinal+':'+i} publicId={current.publicId} documentVersion={current.version} ordinal={photo.ordinal} alt={photo.alt}/>)}</>}/>
  </article>
 </section>;
}
