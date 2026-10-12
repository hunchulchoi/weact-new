'use client';
import {useState} from 'react';
function ThumbnailImage({src,alt}:{src:string;alt:string}){
 const [failed,setFailed]=useState(false);
 return failed?<span className="cms-grid-thumbnail__empty" aria-label={alt+' 없음'}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="3" stroke="currentColor" strokeWidth="1.5"/><circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/><path d="m4 17 5-5 4 4 3-3 4 4" stroke="currentColor" strokeWidth="1.5"/></svg><span>사진 없음</span></span>:<img src={src} alt={alt} width="72" height="54" loading="lazy" decoding="async" onError={()=>setFailed(true)}/>;
}
export function CmsGridThumbnail({id,resource,label,href}:{id:string;resource:string;label:string;href:string}){
 const src='/api/cms/grid-thumbnail?'+new URLSearchParams({resource,id});
 return <a className="cms-grid-thumbnail" href={href} aria-label={label+' 상세 보기'}><ThumbnailImage key={src} src={src} alt={label+' 대표 이미지'}/></a>;
}
