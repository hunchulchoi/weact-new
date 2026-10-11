'use client';
import {useEffect,useRef,useState} from 'react';
import type {Editor} from '@tiptap/core';
import type {Node as ProseMirrorNode} from '@tiptap/pm/model';
import {NodeSelection} from '@tiptap/pm/state';
import {closeHistory} from '@tiptap/pm/history';
import type {EditorDocument} from '@/contracts/cms';
import {isCmsPhotoAttrs,isCmsPhotoPlainText,type CmsPhotoAttrs} from '@/lib/editor/cms-photo';
import {galleryPhotoPosition,type GalleryOrderTarget} from '@/lib/editor/cms-gallery-order';
import './selected-photo-alt.css';

type Owner=Pick<EditorDocument,'resource'|'id'|'version'>;
type Props={editor:Editor;target:GalleryOrderTarget;owner:Owner;scopeToken:unknown;enabled:boolean;canAct:()=>boolean;onComposition?:(active:boolean)=>void;onUpdated?:(node:ProseMirrorNode)=>void};
const RESOURCES=['about','volunteer','donate','stories.intro','stories.rescue','stories.animal_updates','stories.press','stories.notice','stories.report'];
function currentPhoto(editor:Editor,target:GalleryOrderTarget,owner:Owner):boolean{
 try{
  if(!owner || Object.keys(owner).length!==3 || !['resource','id','version'].every(key=>Object.hasOwn(owner,key))
   || !RESOURCES.includes(owner.resource) || typeof owner.id!=='string' || !/^wp:[1-9][0-9]{0,14}$/.test(owner.id)
   || !Number.isSafeInteger(Number(owner.id.slice(3))) || typeof owner.version!=='string' || !/^sha256:[a-f0-9]{64}$/.test(owner.version)
   || editor.isDestroyed || !editor.isEditable || editor.view.composing || editor.view.dom.closest('[inert]'))return false;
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
/** Mutate ALT only; preserve the selected photo and all surrounding/gallery nodes. */
export function applySelectedPhotoAlt(editor:Editor,target:GalleryOrderTarget,alt:string,owner:Owner):boolean{
 try{
  if(!currentPhoto(editor,target,owner) || !isCmsPhotoPlainText(alt,2000) || alt===target.node.attrs.alt)return false;
  const attrs=target.node.attrs,marks=editor.state.storedMarks,tr=closeHistory(editor.state.tr).setNodeMarkup(target.pos,undefined,{...attrs,alt});
  editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc,target.pos)).setStoredMarks(marks));
  const updated=editor.state.doc.nodeAt(target.pos);
  if(!updated || updated.attrs.alt!==alt || Object.keys(attrs).some(key=>key!=='alt' && updated.attrs[key]!==attrs[key]))return false;
  // Keep subsequent caption edits out of this explicit ALT undo step.
  editor.view.dispatch(closeHistory(editor.state.tr));
  return true;
 }catch{return false;}
}
function sameOwner(a:Props,b:Props){return a.editor===b.editor && a.target.pos===b.target.pos && a.target.node===b.target.node
 && a.scopeToken===b.scopeToken && a.owner.resource===b.owner.resource && a.owner.id===b.owner.id && a.owner.version===b.owner.version;}
export function SelectedPhotoAlt(props:Props){
 const [boundary,setBoundary]=useState({props,epoch:0});
 if(!sameOwner(boundary.props,props)){setBoundary({props,epoch:boundary.epoch+1});return null;}
 return <PhotoAltSession key={boundary.epoch} {...props}/>;
}
function PhotoAltSession(props:Props){
 const original=props.target.node.attrs.alt as string;
 const [raw,setRaw]=useState(original),[error,setError]=useState(''),[composing,setComposing]=useState(false);
 const root=useRef<HTMLElement>(null),latest=useRef(props),mounted=useRef(true),localComposition=useRef(false);latest.current=props;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(localComposition.current){localComposition.current=false;latest.current.onComposition?.(false);}};},[]);
 const local=(element:HTMLElement,ending=false)=>mounted.current && latest.current===props && element.isConnected && !!root.current?.contains(element)
  && (ending?localComposition.current:!element.closest('[inert],[aria-disabled="true"]') && (props.enabled || localComposition.current));
 const allowed=()=>{
  const localAuthority=()=>mounted.current && latest.current===props && !!root.current?.isConnected && !root.current.closest('[inert],[aria-disabled="true"]') && props.enabled && !localComposition.current;
  return localAuthority() && props.canAct() && localAuthority() && currentPhoto(props.editor,props.target,props.owner);
 };
 const apply=()=>{
  if(!allowed())return;
  if(!applySelectedPhotoAlt(props.editor,props.target,raw,props.owner)){setError('대체 텍스트는 2,000자 이내의 일반 텍스트로 입력해 주세요.');return;}
  setError('');const node=props.editor.state.doc.nodeAt(props.target.pos);if(node)props.onUpdated?.(node);
 };
 return <section ref={root} className="be-photo-alt" aria-label="선택한 사진 대체 텍스트 편집">
  <label>사진 대체 텍스트<textarea value={raw} maxLength={2000} rows={2} disabled={!props.enabled && !composing}
   onChange={event=>{if(local(event.currentTarget)){setRaw(event.target.value);setError('');}}}
   onCompositionStart={event=>{if(!local(event.currentTarget))return;localComposition.current=true;setComposing(true);props.onComposition?.(true);}}
   onCompositionEnd={event=>{if(!local(event.currentTarget,true))return;localComposition.current=false;setComposing(false);props.onComposition?.(false);}}/></label>
  <p>{raw.length}/2,000자 · 사진의 내용을 설명해 주세요. 비워 적용할 수 있습니다. 적용한 내용만 본문에 반영됩니다.</p>
  <div className="be-photo-alt__actions"><button type="button" disabled={!props.enabled || composing || raw===original} onClick={apply}>대체 텍스트 적용</button>
   <button type="button" disabled={!props.enabled || composing || raw===original} onClick={()=>{if(allowed()){setRaw(original);setError('');}}}>대체 텍스트 편집 취소</button></div>
  {error && <p role="alert">{error}</p>}
 </section>;
}
