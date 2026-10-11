'use client';

import {useEffect,useId,useRef,useState} from 'react';
import type {Editor} from '@tiptap/core';
import type {Node as ProseMirrorNode} from '@tiptap/pm/model';
import {NodeSelection} from '@tiptap/pm/state';
import {closeHistory} from '@tiptap/pm/history';
import type {EditorDocument} from '@/contracts/cms';
import {isCmsPhotoAttrs,isCmsPhotoPlainText,type CmsPhotoAttrs} from '@/lib/editor/cms-photo';
import {galleryPhotoPosition,type GalleryOrderTarget} from '@/lib/editor/cms-gallery-order';
import './selected-photo-caption.css';

type Owner=Pick<EditorDocument,'resource'|'id'|'version'>;
type Props={editor:Editor;target:GalleryOrderTarget;owner:Owner;scopeToken:unknown;enabled:boolean;canAct:()=>boolean;onComposition?:(active:boolean)=>void;onUpdated?:(node:ProseMirrorNode)=>void};
const RESOURCES=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
function currentPhoto(editor:Editor,target:GalleryOrderTarget,owner:Owner):boolean{
  try{
    if(!owner || Object.keys(owner).length!==3 || !['resource','id','version'].every(key=>Object.hasOwn(owner,key))
      || !RESOURCES.includes(owner.resource) || typeof owner.id!=='string' || !/^wp:[1-9][0-9]{0,14}$/.test(owner.id)
      || !Number.isSafeInteger(Number(owner.id.slice(3))) || typeof owner.version!=='string' || !/^sha256:[a-f0-9]{64}$/.test(owner.version)
      || editor.isDestroyed || !editor.isEditable || editor.view.composing || editor.view.dom.closest('[inert],[aria-disabled="true"]'))return false;
    const selection=editor.state.selection;
    if(!(selection instanceof NodeSelection) || selection.from!==target.pos || selection.node!==target.node
      || editor.state.doc.nodeAt(target.pos)!==target.node || target.node.type.name!=='cmsPhoto' || !isCmsPhotoAttrs(target.node.attrs as CmsPhotoAttrs))return false;
    const query=new URLSearchParams((target.node.attrs.src as string).split('?')[1]);
    if(query.get('resource')!==owner.resource || query.get('id')!==owner.id)return false;
    if(selection.$from.depth===0)return true;
    const authority={owner,scopeToken:owner,enabled:true,canAct:()=>true};
    return galleryPhotoPosition(editor,target,authority,()=>authority)!==null;
  }catch{return false;}
}

/** Local caption transaction only; identity, ALT, surrounding nodes and order remain unchanged. */
export function applySelectedPhotoCaption(editor:Editor,target:GalleryOrderTarget,caption:string,owner:Owner):boolean{
  try{
    if(!currentPhoto(editor,target,owner) || !isCmsPhotoPlainText(caption,4000) || caption===target.node.attrs.caption)return false;
    const attrs={...target.node.attrs},marks=editor.state.storedMarks;
    const tr=closeHistory(editor.state.tr).setNodeMarkup(target.pos,undefined,{...attrs,caption});
    editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc,target.pos)).setStoredMarks(marks));
    editor.view.dispatch(closeHistory(editor.state.tr));
    return true;
  }catch{return false;}
}

function sameScope(a:Props,b:Props):boolean{
  return a.editor===b.editor && a.target.pos===b.target.pos && a.target.node===b.target.node
    && Object.is(a.scopeToken,b.scopeToken) && a.owner.resource===b.owner.resource && a.owner.id===b.owner.id && a.owner.version===b.owner.version;
}
export function SelectedPhotoCaption(props:Props){
  const [boundary,setBoundary]=useState({props,epoch:0});
  if(!sameScope(boundary.props,props)){setBoundary({props,epoch:boundary.epoch+1});return null;}
  return <CaptionSession key={boundary.epoch} {...props}/>;
}
function CaptionSession(props:Props){
  const [proof]=useState(()=>({owner:JSON.stringify(props.owner),attrs:JSON.stringify(props.target.node.attrs)}));
  const original=props.target.node.attrs.caption as string;
  const [raw,setRaw]=useState(original),[error,setError]=useState(''),[composing,setComposing]=useState(false);
  const root=useRef<HTMLElement>(null),latest=useRef(props),mounted=useRef(true),localComposition=useRef(false);latest.current=props;
  const hintId=useId(),errorId=useId();
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(localComposition.current){localComposition.current=false;latest.current.onComposition?.(false);}};},[]);
  const frame=()=>mounted.current && latest.current===props && JSON.stringify(props.owner)===proof.owner && JSON.stringify(props.target.node.attrs)===proof.attrs;
  const local=(element:HTMLElement,ending=false)=>frame() && element.isConnected && !!root.current?.contains(element)
    && (ending?localComposition.current:!element.closest('[inert],[aria-disabled="true"]') && (props.enabled===true || localComposition.current));
  const allowed=()=>{
    const authority=()=>frame() && !!root.current?.isConnected && !root.current.closest('[inert],[aria-disabled="true"]') && props.enabled===true && !localComposition.current;
    return authority() && props.canAct() && authority() && currentPhoto(props.editor,props.target,props.owner);
  };
  const apply=()=>{
    if(!allowed())return;
    if(!isCmsPhotoPlainText(raw,4000)){setError('사진 설명은 4,000자 이내의 일반 텍스트로 입력해 주세요. 사용할 수 없는 문자와 대괄호 명령은 제외해 주세요.');return;}
    if(!applySelectedPhotoCaption(props.editor,props.target,raw,props.owner))return;
    setError('');const node=props.editor.state.doc.nodeAt(props.target.pos);if(node)props.onUpdated?.(node);
  };
  return <section ref={root} className="be-photo-caption" aria-label="선택한 사진 설명 편집">
    <label>사진 설명<textarea value={raw} maxLength={4000} rows={3} disabled={props.enabled!==true && !composing}
      aria-invalid={error?true:undefined} aria-describedby={error?`${hintId} ${errorId}`:hintId}
      onChange={event=>{if(local(event.currentTarget)){setRaw(event.target.value);setError('');}}}
      onCompositionStart={event=>{if(!local(event.currentTarget))return;localComposition.current=true;setComposing(true);props.onComposition?.(true);}}
      onCompositionEnd={event=>{if(!local(event.currentTarget,true))return;localComposition.current=false;setComposing(false);props.onComposition?.(false);}}/></label>
    <p id={hintId}>{raw.length}/4,000자 · 적용한 설명만 본문에 반영됩니다. 비워 적용할 수 있습니다.</p>
    <div className="be-photo-caption__actions">
      <button type="button" disabled={props.enabled!==true || composing || raw===original} onClick={apply}>사진 설명 적용</button>
      <button type="button" disabled={props.enabled!==true || composing || raw===original} onClick={()=>{if(allowed()){setRaw(original);setError('');}}}>사진 설명 편집 취소</button>
    </div>
    {error && <p id={errorId} role="alert">{error}</p>}
  </section>;
}
