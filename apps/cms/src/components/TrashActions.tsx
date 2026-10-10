'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import type {EditorDocument} from '@/contracts/cms';
import type {EditorTrashInput} from '@/contracts/cms-trash';
import {EditorRequestError} from '@/lib/editor/request-error';
import './TrashActions.css';
type Props={document:EditorDocument;blocked:boolean;dirty:boolean;onAction:(operation:'trash'|'untrash',input:EditorTrashInput,signal:AbortSignal)=>Promise<void>};
const ERRORS:Record<string,string>={AUTH_REQUIRED:'세션이 만료되었습니다. 현재 입력은 유지됩니다. 다시 로그인해 주세요.',FORBIDDEN:'이 글의 휴지통 상태를 변경할 권한이 없습니다. 현재 입력은 유지됩니다.',NOT_FOUND:'글을 찾을 수 없습니다. 현재 입력은 유지됩니다.',CONFLICT:'글이 변경되었습니다. 현재 입력을 유지했으니 최신 글을 확인해 주세요.'};
export function TrashActions({document,blocked,dirty,onAction}:Props){
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const inFlight=useRef(false),active=useRef<AbortController|null>(null),sequence=useRef(0),mounted=useRef(true),pending=useRef<{hash:string;mutationId:string}|null>(null);
 useLayoutEffect(()=>{mounted.current=true;sequence.current++;active.current?.abort();inFlight.current=false;setBusy(false);setError(null);pending.current=null;return()=>{mounted.current=false;sequence.current++;active.current?.abort();};},[document.id,document.resource,document.version]);
 const inTrash=document.status==='trash';
 const permitted=document.operations.view===true && (inTrash?document.trash?.untrash===true:['draft','publish'].includes(document.status) && document.trash?.trash===true);
 async function change(){
  if(!permitted || blocked || inFlight.current)return;
  const operation=inTrash?'untrash':'trash';
  const message=inTrash?'이 글을 초안으로 되돌릴까요? 홈페이지에 공개되지는 않습니다.':'이 글을 휴지통으로 이동할까요? 홈페이지에서 공개가 중단됩니다.'+(dirty?' 저장하지 않은 변경은 저장되지 않습니다.':'');
  if(!window.confirm(message))return;
  const input={id:document.id,resource:document.resource,version:document.version};const hash=JSON.stringify({operation,...input});
  if(pending.current?.hash!==hash)pending.current={hash,mutationId:crypto.randomUUID()};
  const controller=new AbortController();active.current=controller;const initiated=++sequence.current;
  inFlight.current=true;setBusy(true);setError(null);
  const current=()=>mounted.current && !controller.signal.aborted && sequence.current===initiated;
  try{await onAction(operation,{...input,mutationId:pending.current.mutationId},controller.signal);}
  catch(e){if(current())setError(e instanceof EditorRequestError?ERRORS[e.code]??'처리하지 못했습니다. 현재 입력을 유지했으니 같은 요청으로 다시 시도해 주세요.':'처리하지 못했습니다. 현재 입력을 유지했으니 같은 요청으로 다시 시도해 주세요.');}
  finally{if(current()){inFlight.current=false;setBusy(false);}}
 }
 if(!document.operations.view || (!inTrash && !permitted))return null;
 return <section className="weact-trash-actions" aria-label={inTrash?'휴지통 글':'글 보관'} aria-busy={busy}>
  {inTrash && <><h2>{document.title}</h2><p>휴지통에 있는 글입니다. 되돌리면 초안으로 복구됩니다.</p></>}
  {permitted && <button type="button" className="button" disabled={blocked || busy} onClick={()=>void change()}>{busy && <span className="weact-trash-actions__spinner" aria-hidden="true"/>}{busy?(inTrash?'되돌리는 중…':'휴지통 이동 중…'):(inTrash?'되돌리기':'휴지통으로 이동')}</button>}
  {error && <p role="alert">{error}</p>}
 </section>;
}
