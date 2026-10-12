'use client';
import {useState} from 'react';
export function LegacyFeaturedPhoto({resource,id,title}:{resource:string;id:string;title:string}){
 const [failed,setFailed]=useState(false);
 if(failed)return <p>등록된 대표 사진을 불러올 수 없습니다.</p>;
 const src='/api/cms/grid-thumbnail?'+new URLSearchParams({resource,id});
 return <div className="be-legacy-featured"><img src={src} alt={title+' 대표 사진'} width="180" height="180" loading="lazy" decoding="async" onError={()=>setFailed(true)}/><p>기존 글의 첫 번째 이미지를 표시합니다.</p></div>;
}
