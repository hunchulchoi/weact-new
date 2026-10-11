'use client';
import {useEffect,useRef,useState} from 'react';
import type {Editor} from '@tiptap/core';
import type {Node as ProseMirrorNode} from '@tiptap/pm/model';
import {validateLinkCardMetadata} from '@/lib/link-card-metadata';
import {isCurrentLinkCardTarget,type CmsLinkCardUrlTarget,type LinkCardUrlOwner} from '@/lib/editor/cms-link-card-url';
import {editSelectedLinkCardDescription} from '@/lib/editor/cms-link-card-description';
import './selected-link-card-description.css';

type Props={editor:Editor;target:CmsLinkCardUrlTarget;owner:LinkCardUrlOwner;scopeToken:unknown;enabled:boolean;canAct:()=>boolean;onComposition?:(active:boolean)=>void;onUpdated?:(node:ProseMirrorNode)=>void};
function sameOwner(a:Props,b:Props){return a.editor===b.editor && a.target.node===b.target.node && a.target.pos===b.target.pos && a.scopeToken===b.scopeToken && a.owner.resource===b.owner.resource && a.owner.id===b.owner.id && a.owner.version===b.owner.version;}
/** Unfinished input belongs to the exact selected card and current document/source. */
export function SelectedLinkCardDescription(props:Props){
 const [boundary,setBoundary]=useState({props,epoch:0});
 if(!sameOwner(boundary.props,props)){setBoundary({props,epoch:boundary.epoch+1});return null;}
 return <DescriptionSession key={boundary.epoch} {...props}/>;
}
function DescriptionSession(props:Props){
 const original=props.target.node.attrs.description??'',metadata=validateLinkCardMetadata(props.target.node.attrs.description??null,props.target.node.attrs.fetchedAt??null);
 const [raw,setRaw]=useState<string>(original),[error,setError]=useState(''),[composing,setComposing]=useState(false);
 const root=useRef<HTMLElement>(null),latest=useRef(props),mounted=useRef(true),localComposition=useRef(false);latest.current=props;
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(localComposition.current){localComposition.current=false;latest.current.onComposition?.(false);}};},[]);
 const localEvent=(element:HTMLElement,ending=false)=>mounted.current && latest.current===props && element.isConnected && !!root.current?.contains(element)
  && (ending?localComposition.current:!element.closest('[inert],[aria-disabled="true"]') && (props.enabled || localComposition.current));
 const allowed=()=>mounted.current && latest.current===props && !!root.current?.isConnected && !root.current.closest('[inert],[aria-disabled="true"]')
  && props.enabled && !localComposition.current && props.canAct() && isCurrentLinkCardTarget(props.editor,props.target);
 const apply=()=>{
  if(!allowed())return;
  if(!editSelectedLinkCardDescription(props.editor,props.target,raw,props.owner)){setError('설명은 500자 이내의 일반 텍스트로 입력해 주세요.');return;}
  setError('');const node=props.editor.state.doc.nodeAt(props.target.pos);if(node)props.onUpdated?.(node);
 };
 return <section ref={root} className="be-link-description" aria-label="선택한 카드 설명 편집">
  <h3>카드 설명 편집</h3>
  {!metadata || metadata.fetchedAt===null?<p>링크 정보를 가져온 뒤 설명을 편집할 수 있습니다.</p>:<>
   <label>선택한 카드 설명<textarea value={raw} maxLength={500} rows={3} disabled={!props.enabled && !composing}
    onChange={event=>{if(localEvent(event.currentTarget)){setRaw(event.target.value);setError('');}}}
    onCompositionStart={event=>{if(!localEvent(event.currentTarget))return;localComposition.current=true;setComposing(true);props.onComposition?.(true);}}
    onCompositionEnd={event=>{if(!localEvent(event.currentTarget,true))return;localComposition.current=false;setComposing(false);props.onComposition?.(false);}}/></label>
   <p className="be-link-description__hint">{raw.length}/500자 · 비워 적용하면 카드 설명이 제거됩니다.</p>
   <div className="be-link-description__actions">
    <button type="button" disabled={!props.enabled || composing || raw===original} onClick={apply}>설명 적용</button>
    <button type="button" disabled={!props.enabled || composing || raw===original} onClick={()=>{if(allowed()){setRaw(original);setError('');}}}>설명 편집 취소</button>
   </div>{error && <p role="alert">{error}</p>}
  </>}
 </section>;
}
