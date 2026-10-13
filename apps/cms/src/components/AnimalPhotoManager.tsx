'use client';
import {useEffect,useRef,useState} from 'react';
import {ANIMAL_OWNED_PHOTO} from '@/lib/animal-photo-input';
export function AnimalPhotoManager({photos,animalId,disabled,onChange,onEnsureSaved,onBusyChange}:{photos:string[];animalId:string|null;disabled:boolean;onChange:(photos:string[])=>void;onEnsureSaved:()=>Promise<string|null>;onBusyChange:(busy:boolean)=>void}){
 const [uploading,setUploading]=useState(false),[notice,setNotice]=useState(''),controller=useRef<AbortController|null>(null),latest=useRef({photos,onChange,onEnsureSaved,onBusyChange});latest.current={photos,onChange,onEnsureSaved,onBusyChange};
 useEffect(()=>()=>controller.current?.abort(),[]);
 async function upload(file:File){
  if(disabled||uploading)return;
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size<12||file.size>20*1024*1024){setNotice('JPG, PNG, WebP 사진(20MB 이하)을 선택해 주세요.');return;}
  if(photos.length>=40){setNotice('사진은 최대 40장까지 등록할 수 있습니다.');return;}
  setUploading(true);latest.current.onBusyChange(true);setNotice('사진을 올리는 중…');const abort=new AbortController();controller.current=abort;
  try{const id=animalId??await latest.current.onEnsureSaved();if(!id){setNotice('이름과 구조·보호 기록을 입력한 후 사진을 선택해 주세요.');return;}
   const response=await fetch(`/api/cms/owned-animals/${id}/media`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':file.type,'X-CMS-Mutation-Id':crypto.randomUUID()},body:file,signal:abort.signal});if(!response.ok)throw new Error();const media=await response.json(),src=`/api/cms/animal-media/${media.assetId}?variant=detail_960&sha=${media.variants?.detail_960?.sha256}`;if(!ANIMAL_OWNED_PHOTO.test(src))throw new Error();if(abort.signal.aborted)return;
   latest.current.onChange([...latest.current.photos,src]);setNotice('사진을 추가했습니다. 초안을 저장하면 반영됩니다.');
  }catch{if(!abort.signal.aborted)setNotice('사진을 올리지 못했습니다. 다시 시도해 주세요.');}finally{if(!abort.signal.aborted){setUploading(false);latest.current.onBusyChange(false);}}
 }
 const blocked=disabled||uploading;
 function move(index:number,direction:number){const next=[...photos],target=index+direction;[next[index],next[target]]=[next[target]!,next[index]!];onChange(next);}
 return <div className="animal-photo-manager" role="group" aria-label="개체 이미지 관리"><h2>사진 관리</h2><p>첫 번째 사진이 대표사진입니다. 사진 변경 후 초안을 저장해 주세요.</p>{!disabled&&<label className="animal-photo-manager__upload">사진 추가<input aria-label="개체 사진 추가" type="file" accept="image/jpeg,image/png,image/webp" disabled={blocked} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void upload(file);}}/></label>}{photos.length===0&&<p>등록된 사진이 없습니다.</p>}<div className="animal-photo-manager__grid">{photos.map((src,index)=><div className="animal-photo-manager__card" key={src}><img src={src} alt={'개체 사진 '+(index+1)}/><p>{index===0?'대표사진':'사진 '+(index+1)}</p>{!disabled&&<div className="animal-photo-manager__actions"><button type="button" disabled={blocked||index===0} onClick={()=>onChange([src,...photos.filter(p=>p!==src)])}>대표사진으로</button><button type="button" aria-label={'사진 '+(index+1)+' 앞으로'} disabled={blocked||index===0} onClick={()=>move(index,-1)}>앞으로</button><button type="button" aria-label={'사진 '+(index+1)+' 뒤로'} disabled={blocked||index===photos.length-1} onClick={()=>move(index,1)}>뒤로</button><button type="button" aria-label={'사진 '+(index+1)+' 삭제'} disabled={blocked} onClick={()=>onChange(photos.filter(p=>p!==src))}>삭제</button></div>}</div>)}</div>{notice&&<p role="status">{notice}</p>}</div>;
}
