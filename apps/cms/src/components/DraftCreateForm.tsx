'use client';
import {useEffect,useRef,useState} from 'react';
import type {EditorCreateInput} from '@/contracts/cms-create';
import {EditorRequestError} from '@/lib/editor/request-error';
import './DraftCreateForm.css';
type Props={resource:EditorCreateInput['resource'];category:EditorCreateInput['category'];onCreate:(input:EditorCreateInput,signal:AbortSignal)=>Promise<void>;onCancel:()=>void;onDirtyChange?:(dirty:boolean)=>void};
const ERRORS:Record<string,string>={AUTH_REQUIRED:'로그인이 필요합니다. 다시 로그인해 주세요.',FORBIDDEN:'초안을 만들 권한이 없습니다.',CONFLICT:'요청 내용이 변경되었습니다. 제목을 확인하고 다시 시도해 주세요.',INVALID_REQUEST:'제목을 확인하고 다시 시도해 주세요.',WRITE_DISABLED:'현재 초안을 만들 수 없습니다.'};
function validTitle(value:string){return value.isWellFormed() && !/[\u0000-\u001f\u007f<>]/.test(value) && !/\[(?:\/?[a-z][\w-]*)(?:\s|\])/i.test(value) && [...value.trim()].length>=1 && [...value.trim()].length<=300 && new TextEncoder().encode(value.trim()).length<=1200;}
export function DraftCreateForm({resource,category,onCreate,onCancel,onDirtyChange}:Props){
 const [title,setTitle]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const mounted=useRef(true),busyRef=useRef(false),active=useRef<AbortController|null>(null),pending=useRef<{hash:string;mutationId:string}|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;active.current?.abort();};},[]);
 async function submit(){
  if(busyRef.current)return;
  if(!validTitle(title)){setError('제목은 줄바꿈이나 태그 없이 1~300자로 입력해 주세요.');return;}
  const canonical={resource,title:title.trim(),category};const hash=JSON.stringify(canonical);
  if(pending.current?.hash!==hash)pending.current={hash,mutationId:crypto.randomUUID()};
  const controller=new AbortController();active.current=controller;busyRef.current=true;setBusy(true);setError(null);
  try{await onCreate({...canonical,mutationId:pending.current.mutationId},controller.signal);}
  catch(e){if(mounted.current && !controller.signal.aborted)setError(e instanceof EditorRequestError?ERRORS[e.code]??'초안을 만들지 못했습니다. 입력을 유지했으니 다시 시도해 주세요.':'초안을 만들지 못했습니다. 입력을 유지했으니 다시 시도해 주세요.');}
  finally{if(mounted.current && !controller.signal.aborted){busyRef.current=false;setBusy(false);}}
 }
 return <section className="weact-draft-create" aria-label="새 글 작성"><h2>새 글 작성</h2><p>제목을 정하고 초안을 만든 뒤 본문과 사진을 편집하세요.</p>
  <form aria-label="새 글 초안 만들기" aria-busy={busy} noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
   <label htmlFor="weact-draft-title">새 글 제목</label>
   <textarea id="weact-draft-title" rows={2} maxLength={600} required disabled={busy} value={title} aria-describedby="weact-draft-title-help weact-draft-error" aria-invalid={error?true:undefined} onChange={e=>{setTitle(e.target.value);setError(null);onDirtyChange?.(e.target.value.length>0);}}/>
   <p id="weact-draft-title-help">줄바꿈 없이 최대 300자까지 입력할 수 있습니다.</p>
   <div id="weact-draft-error">{error && <p role="alert">{error}</p>}</div>
   {busy && <p role="status"><span className="weact-draft-create__spinner" aria-hidden="true"/>초안 생성 중입니다. 화면을 떠나도 초안이 만들어질 수 있습니다.</p>}
   <div className="weact-draft-create__actions"><button type="submit" className="button button--primary" disabled={busy}>{busy?'초안 만드는 중…':'초안 만들기'}</button><button type="button" className="button" onClick={onCancel}>목록으로</button></div>
  </form>
 </section>;
}
