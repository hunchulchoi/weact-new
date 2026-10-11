'use client';
import {useId,useLayoutEffect,useRef,useState} from 'react';
import type {EditorDocument} from '@/contracts/cms';
import './editor-discard-changes.css';

type Props={owner:EditorDocument;scopeToken:unknown;dirty:boolean;blocked:boolean;canDiscard:()=>boolean;inputRevision:()=>number;onDiscard:(owner:EditorDocument)=>boolean};
type Review={props:Props;stamp:string;revision:number};
function stamp(owner:EditorDocument):string|null{try{return JSON.stringify(owner);}catch{return null;}}
/** Only the editor's verified current saved receipt may replace a local draft. No request is made. */
export function EditorDiscardChanges(props:Props){
 const current=useRef(props);current.current=props;
 const [review,setReview]=useState<Review|null>(null),[error,setError]=useState<string|null>(null);
 const activeReview=useRef<Review|null>(null);
 const alive=useRef(false),composing=useRef(false),root=useRef<HTMLDivElement>(null),opener=useRef<HTMLButtonElement>(null),keep=useRef<HTMLButtonElement>(null),apply=useRef<HTMLButtonElement>(null),label=useId(),description=useId();
 const eligible=props.dirty&&props.owner.operations.view&&props.owner.operations.edit&&props.owner.compatibility.editable;
 useLayoutEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
 useLayoutEffect(()=>{activeReview.current=null;setReview(null);setError(null);composing.current=false;},[props.owner,props.scopeToken,stamp(props.owner),props.dirty,props.blocked,props.onDiscard]);
 useLayoutEffect(()=>{if(review)keep.current?.focus();},[review]);
 const usable=()=>alive.current&&!!root.current?.isConnected&&!root.current.closest('[inert], [aria-disabled="true"]')&&!composing.current;
 function allowed(){const p=current.current;try{return usable()&&p.dirty&&!p.blocked&&p.owner.operations.view&&p.owner.operations.edit&&p.owner.compatibility.editable&&p.canDiscard()===true;}catch{return false;}}
 function close(restoreFocus=true){activeReview.current=null;setReview(null);composing.current=false;if(restoreFocus&&alive.current&&opener.current?.isConnected)opener.current.focus();}
 function open(){if(!allowed())return;const p=current.current,s=stamp(p.owner);if(s===null)return;let revision:number;try{revision=p.inputRevision();}catch{return;}if(!Number.isSafeInteger(revision)||revision<0)return;setError(null);const next={props:p,stamp:s,revision};activeReview.current=next;setReview(next);}
 function confirm(){
  if(!review||activeReview.current!==review||!usable())return;
  if(!allowed()){close();setError('현재 입력과 저장본을 다시 확인해 주세요.');return;}
  const p=current.current;
  try{
   if(p.owner!==review.props.owner||!Object.is(p.scopeToken,review.props.scopeToken)||p.onDiscard!==review.props.onDiscard||stamp(p.owner)!==review.stamp||p.inputRevision()!==review.revision){close();setError('현재 입력과 저장본을 다시 확인해 주세요.');return;}
   activeReview.current=null;
   if(p.onDiscard(p.owner)!==true){close();setError('변경을 취소하지 못했습니다. 현재 입력을 다시 확인해 주세요.');return;}
   close(false);
  }catch{close();setError('변경을 취소하지 못했습니다. 현재 입력을 다시 확인해 주세요.');}
 }
 if(!eligible)return null;
 return <div ref={root} className="editor-discard-changes"><button ref={opener} type="button" className="be-secondary" disabled={props.blocked} onClick={open}>변경 취소</button>
  {review&&<div className="editor-discard-changes__overlay"><section role="alertdialog" aria-modal="true" aria-labelledby={label} aria-describedby={description} onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}} onKeyDown={event=>{
   if(event.nativeEvent.isComposing||event.keyCode===229||composing.current){if(event.key==='Enter')event.preventDefault();return;}
   if(event.key==='Escape'){event.preventDefault();close();}
   if(event.key==='Tab'){if(event.shiftKey&&document.activeElement===keep.current){event.preventDefault();apply.current?.focus();}else if(!event.shiftKey&&document.activeElement===apply.current){event.preventDefault();keep.current?.focus();}}
  }}><h3 id={label}>변경을 취소할까요?</h3><p id={description}>저장하지 않은 제목, 본문, 대표 사진 변경을 버리고 현재 확인된 저장본으로 돌아갑니다. 홈페이지에 저장된 글은 바뀌지 않습니다. 본문의 실행 취소 이력도 초기화됩니다.</p><div className="editor-discard-changes__actions"><button ref={keep} type="button" onClick={()=>{if(usable())close();}}>계속 편집</button><button ref={apply} type="button" onClick={confirm}>저장본으로 돌아가기</button></div></section></div>}
  {error&&<p role="alert">{error}</p>}
 </div>;
}
