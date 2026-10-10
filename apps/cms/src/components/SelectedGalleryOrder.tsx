'use client';
import {useRef} from 'react';
import type {Editor} from '@tiptap/core';
import {galleryPhotoPosition,moveSelectedGalleryPhoto,moveSelectedGalleryPhotoToBoundary,type GalleryOrderAuthority,type GalleryOrderTarget} from '@/lib/editor/cms-gallery-order';
import './selected-gallery-order.css';

type Props={editor:Editor;target:GalleryOrderTarget;owner:GalleryOrderAuthority['owner'];scopeToken:unknown;enabled:boolean;canAct:()=>boolean};
/** This control belongs inside the editor's selected-photo panel, never a server component. */
export function SelectedGalleryOrder(props:Props){
 const root=useRef<HTMLElement>(null);
 const latest=useRef(props);latest.current=props;
 const authority:GalleryOrderAuthority={owner:{...props.owner},scopeToken:props.scopeToken,enabled:props.enabled,canAct:props.canAct};
 const current=():GalleryOrderAuthority=>{const fresh=latest.current;return {owner:fresh.owner,scopeToken:fresh.scopeToken,enabled:fresh.enabled,
  canAct:()=>fresh.editor===props.editor && fresh.target.pos===props.target.pos && fresh.target.node===props.target.node && !root.current?.closest('[inert]') && fresh.canAct()};};
 const position=galleryPhotoPosition(props.editor,props.target,authority,current);
 return <section ref={root} className="be-gallery-order" aria-label="갤러리 사진 순서">
  <h3>갤러리 사진 순서</h3>
  <p role="status" aria-live="polite" aria-atomic="true">{position?`갤러리 사진 ${position.count}장 중 ${position.index+1}번째`:'현재는 사진 순서를 변경할 수 없습니다.'}</p>
  <div className="be-gallery-order__actions">
   <button type="button" disabled={!position || position.index===0} onClick={()=>moveSelectedGalleryPhoto(props.editor,props.target,-1,authority,current)}>이전 위치로 이동</button>
   <button type="button" disabled={!position || position.index===position.count-1} onClick={()=>moveSelectedGalleryPhoto(props.editor,props.target,1,authority,current)}>다음 위치로 이동</button>
   <button type="button" disabled={!position || position.index===0} onClick={()=>moveSelectedGalleryPhotoToBoundary(props.editor,props.target,'first',authority,current)}>맨 앞으로 이동</button>
   <button type="button" disabled={!position || position.index===position.count-1} onClick={()=>moveSelectedGalleryPhotoToBoundary(props.editor,props.target,'last',authority,current)}>맨 뒤로 이동</button>
  </div>
 </section>;
}
