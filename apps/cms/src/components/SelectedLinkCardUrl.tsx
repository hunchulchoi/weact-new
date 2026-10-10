'use client';
import {useEffect,useRef,useState} from 'react';
import type {Editor} from '@tiptap/core';
import type {Node as ProseMirrorNode} from '@tiptap/pm/model';
import type {LinkMetadataInput,LinkMetadataResult} from '@/contracts/link-metadata';
import {normalizeLinkCard} from '@/lib/link-card';
import {isCurrentLinkCardTarget,linkCardUrlProposal,replaceSelectedLinkCardUrl,type CmsLinkCardUrlTarget,type LinkCardUrlOwner,type LinkCardUrlProposal} from '@/lib/editor/cms-link-card-url';
import './selected-link-card-url.css';

type Props={editor:Editor;target:CmsLinkCardUrlTarget;owner:LinkCardUrlOwner;scopeToken:unknown;enabled:boolean;canAct:()=>boolean;
 onRequest:(input:LinkMetadataInput,signal:AbortSignal)=>Promise<LinkMetadataResult>;onComposition?:(active:boolean)=>void;onUpdated?:(node:ProseMirrorNode)=>void};
type Review={authority:Props;proposal:LinkCardUrlProposal;requestedUrl:string};
const FAILURE='링크 정보를 가져오지 못했습니다. 기존 카드는 그대로 유지됩니다.';

function sameOwner(previous:Props,next:Props){return previous.editor===next.editor&&previous.target.node===next.target.node&&previous.target.pos===next.target.pos&&previous.scopeToken===next.scopeToken&&previous.onRequest===next.onRequest&&previous.owner.id===next.owner.id&&previous.owner.resource===next.owner.resource&&previous.owner.version===next.owner.version;}
/** A new document/source/card never inherits a composing URL draft or callbacks. */
export function SelectedLinkCardUrl(props:Props){
 const [boundary,setBoundary]=useState({props,epoch:0});
 if(!sameOwner(boundary.props,props)){setBoundary({props,epoch:boundary.epoch+1});return null;}
 return <LinkCardUrlSession key={boundary.epoch} {...props}/>;
}
function LinkCardUrlSession(props:Props){
 const [url,setUrl]=useState(props.target.node.attrs.url as string),[review,setReview]=useState<Review|null>(null),[useTitle,setUseTitle]=useState(false),[pending,setPending]=useState(false),[error,setError]=useState(''),[composing,setComposing]=useState(false);
 const root=useRef<HTMLElement>(null);
 const localComposition=useRef(false),latest=useRef(props),active=useRef<{controller:AbortController;sequence:number}|null>(null),sequence=useRef(0),mounted=useRef(true);
 latest.current=props;
 const localEvent=(node:HTMLElement,ending=false)=>mounted.current && latest.current===props && node.isConnected && !!root.current?.contains(node) && (ending?localComposition.current:!node.closest('[inert],[aria-disabled="true"]') && (props.enabled || localComposition.current));
 const cancel=()=>{sequence.current++;active.current?.controller.abort();active.current=null;};
 const same=(old:Props)=>{const fresh=latest.current;return mounted.current && !!root.current?.isConnected && !root.current.closest('[inert],[aria-disabled="true"]') && fresh.editor===old.editor && fresh.target.node===old.target.node && fresh.target.pos===old.target.pos && fresh.scopeToken===old.scopeToken && fresh.onRequest===old.onRequest
  && fresh.owner.id===old.owner.id && fresh.owner.resource===old.owner.resource && fresh.owner.version===old.owner.version && fresh.enabled && !localComposition.current && fresh.canAct() && isCurrentLinkCardTarget(fresh.editor,fresh.target);};
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;cancel();if(localComposition.current)latest.current.onComposition?.(false);};},[]);
 useEffect(()=>{cancel();setReview(null);setUseTitle(false);setPending(false);setError('');if(!localComposition.current)setUrl(props.target.node.attrs.url);},[props.target.node,props.target.pos,props.owner.id,props.owner.resource,props.owner.version,props.scopeToken,props.onRequest]);
 // Busy/IME toggles revoke actions and receipts, without replacing the user's URL draft.
 useEffect(()=>{if(!props.enabled){cancel();setReview(null);setUseTitle(false);setPending(false);setError('');}},[props.enabled]);
 const visible=review && same(review.authority)?review:null;
 const lookup=async()=>{
  const fresh=latest.current;if(active.current || !same(fresh))return;
  const authority={...fresh,owner:{resource:fresh.owner.resource,id:fresh.owner.id,version:fresh.owner.version},target:{pos:fresh.target.pos,node:fresh.target.node}};
  const normalized=normalizeLinkCard(url,'링크');
  if(!normalized || normalized.url===authority.target.node.attrs.url){setError('다른 공개 HTTPS 주소를 입력해 주세요.');return;}
  cancel();const controller=new AbortController(),requestSequence=++sequence.current;
  active.current={controller,sequence:requestSequence};setPending(true);setReview(null);setUseTitle(false);setError('');
  let timer:ReturnType<typeof setTimeout>|undefined,abortListener:(()=>void)|undefined;
  const current=()=>mounted.current && sequence.current===requestSequence && !controller.signal.aborted && same(authority);
  try{
   const timeout=new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('Bounded metadata request'));},15000);});
   const aborted=new Promise<never>((_resolve,reject)=>{abortListener=()=>reject(new Error('Cancelled metadata request'));controller.signal.addEventListener('abort',abortListener,{once:true});});
   const response=await Promise.race([Promise.resolve().then(()=>{if(!current())throw new Error('Stale metadata request');return authority.onRequest({resource:authority.owner.resource,id:authority.owner.id,version:authority.owner.version,url:normalized.url},controller.signal);}),timeout,aborted]);
   if(!current())return;
   const proposal=linkCardUrlProposal(response,authority.target.node.attrs.title);
   if(!proposal || proposal.url===authority.target.node.attrs.url)throw new Error('Invalid reviewed receipt');
   setReview({authority,proposal,requestedUrl:normalized.url});
  }catch{if(mounted.current && sequence.current===requestSequence && same(authority))setError(FAILURE);}
  finally{if(timer!==undefined)clearTimeout(timer);if(abortListener)controller.signal.removeEventListener('abort',abortListener);if(active.current?.sequence===requestSequence){active.current=null;if(mounted.current)setPending(false);}}
 };
 const apply=()=>{
  if(!mounted.current || !root.current?.isConnected)return;
  if(!visible || !same(visible.authority) || !replaceSelectedLinkCardUrl(props.editor,props.target,visible.proposal,useTitle,props.owner)){cancel();setReview(null);setError('현재 카드를 다시 선택한 뒤 주소를 확인해 주세요.');return;}
  const node=props.editor.state.doc.nodeAt(props.target.pos);if(node)props.onUpdated?.(node);setReview(null);setError('');setUseTitle(false);setUrl(visible.proposal.url);
 };
 return <section ref={root} className="be-link-url" aria-label="선택한 카드 주소 변경">
  <h3>카드 주소 변경</h3><p>기존 제목은 유지됩니다. 기존 설명은 조회한 새 설명으로 바뀌며, 새 설명이 없으면 지워집니다. 기존 썸네일은 제거되며 교체 후 별도로 가져올 수 있습니다.</p>
  <label>새 카드 주소<input type="url" value={url} maxLength={2048} disabled={!props.enabled && !composing}
   onChange={event=>{if(!localEvent(event.currentTarget))return;cancel();setPending(false);setReview(null);setError('');setUseTitle(false);setUrl(event.target.value);}}
   onCompositionStart={event=>{if(!localEvent(event.currentTarget))return;localComposition.current=true;setComposing(true);cancel();setPending(false);setReview(null);props.onComposition?.(true);}}
   onCompositionEnd={event=>{if(!localEvent(event.currentTarget,true))return;localComposition.current=false;setComposing(false);props.onComposition?.(false);}}/></label>
  <button type="button" disabled={!props.enabled || composing || pending} onClick={()=>void lookup()}>새 주소 정보 가져오기</button>
  {pending && <p role="status"><span className="be-link-url__spinner" aria-hidden="true"/>새 주소의 링크 정보를 가져오는 중…</p>}
  {error && <p role="alert">{error}</p>}
  {visible && <div className="be-link-url__review">
   <strong>{visible.requestedUrl===visible.proposal.url?'검토할 주소':'조회 후 주소'}</strong><p>{visible.proposal.url}</p><p>출처: {visible.proposal.source}</p>
   <p>{visible.proposal.description??'설명 정보가 없습니다.'}</p>
   {visible.proposal.fetchedTitle!==null?<label><input type="checkbox" aria-label="가져온 제목도 적용" checked={useTitle} onChange={event=>{if(same(props)&&localEvent(event.currentTarget))setUseTitle(event.target.checked);}}/>가져온 제목도 적용<span>{visible.proposal.fetchedTitle}</span></label>:<p>제목 정보가 없습니다. 현재 제목을 유지합니다.</p>}
   <button type="button" disabled={!props.enabled || composing || pending} onClick={apply}>검토한 주소로 교체</button>
   <button type="button" onClick={()=>{if(!same(props))return;cancel();setReview(null);setUseTitle(false);setError('');}}>주소 변경 취소</button>
  </div>}
 </section>;
}
