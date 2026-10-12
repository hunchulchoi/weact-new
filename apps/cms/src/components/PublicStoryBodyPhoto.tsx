'use client';
import {useState} from 'react';
import './public-story-body-photo.css';
export function PublicStoryBodyPhoto({publicId,documentVersion,ordinal,alt}:{publicId:string;documentVersion:string;ordinal:number;alt:string}){
 const src='/public/story-photos/'+publicId+'?'+new URLSearchParams({documentVersion,ordinal:String(ordinal)});
 return <Photo key={src} src={src} alt={alt}/>;
}
function Photo({src,alt}:{src:string;alt:string}){
 const [failed,setFailed]=useState(false);
 return <figure className="weact-story-body-photo">{failed?<p role="status">본문 사진을 불러올 수 없습니다.</p>:<img src={src} alt={alt} loading="lazy" decoding="async" onError={()=>setFailed(true)}/>}</figure>;
}
