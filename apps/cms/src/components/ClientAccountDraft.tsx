'use client';
import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {MAX_CLIENT_ACCOUNTS,type ClientAccountPage,type ClientAccountDelegation} from '@/contracts/client-accounts';
import type {ClientAccountChangeInput} from '@/contracts/client-account-change';
import type {ClientAccountMutationResult} from '@/contracts/client-account-mutation';
import {ClientAccountConfirmation,type ClientAccountReviewedPatch} from './ClientAccountConfirmation';
import './client-account-draft.css';
const protectionLabels={self:'자기 계정 보호',last_account_manager:'마지막 계정 관리 담당자 보호'};
function exact(value:unknown,keys:string[]):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));}
function identity(value:unknown):value is number{return Number.isSafeInteger(value)&&(value as number)>0;}
function label(value:unknown):value is string{return typeof value==='string'&&value.length<=500&&value.isWellFormed()&&Array.from(value).length<=250&&new TextEncoder().encode(value).byteLength<=1000&&!/[\u0000-\u001f\u007f]/.test(value);}
function delegation(value:unknown):value is ClientAccountDelegation{return exact(value,['create','delete'])&&typeof value.create==='boolean'&&typeof value.delete==='boolean';}
function pageValue(value:unknown):ClientAccountPage{
 if(!exact(value,['actor','version','canEdit','delegation','clients'])||!exact(value.actor,['id','label'])||!identity(value.actor.id)||!label(value.actor.label)||typeof value.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(value.version)||value.canEdit!==false||!delegation(value.delegation)||!Array.isArray(value.clients)||value.clients.length>MAX_CLIENT_ACCOUNTS)throw new Error();
 let previous=0;
 for(const row of value.clients){
  if(!exact(row,['id','label','disabled','delegation','protectedReasons'])||!identity(row.id)||row.id<=previous||!label(row.label)||typeof row.disabled!=='boolean'||!delegation(row.delegation)||!Array.isArray(row.protectedReasons)||row.protectedReasons.length>2||new Set(row.protectedReasons).size!==row.protectedReasons.length||row.protectedReasons.some(reason=>typeof reason!=='string'||!Object.hasOwn(protectionLabels,reason)))throw new Error();
  previous=row.id;
 }
 const page=value as ClientAccountPage,managers=page.clients.filter(row=>!row.disabled&&(row.delegation.create||row.delegation.delete));
 for(const row of page.clients){const expected=[];if(row.id===page.actor.id)expected.push('self');if(managers.length===1&&managers[0]===row)expected.push('last_account_manager');if(JSON.stringify(expected)!==JSON.stringify(row.protectedReasons))throw new Error();}
 const actor=page.clients.find(row=>row.id===page.actor.id);
 if(actor&&(actor.disabled||actor.delegation.create!==page.delegation.create||actor.delegation.delete!==page.delegation.delete))throw new Error();
 return page;
}

type Props={page:ClientAccountPage;scopeToken:unknown;ready?:boolean;onConfirm?:(input:ClientAccountChangeInput,signal:AbortSignal)=>Promise<ClientAccountMutationResult>;onComplete?:(result:ClientAccountMutationResult)=>void};
type Frame={source:ClientAccountPage;scope:unknown;fingerprint:string|null;ready:boolean;confirm:Props['onConfirm'];complete:Props['onComplete']};
type Draft={frame:Frame;operation:'create'|'delete';mutationId:string;step:'form'|'review'|'confirm';login:string;displayName:string;target:string;reviewed?:{snapshot:ClientAccountPage;patch:ClientAccountReviewedPatch}};
function shown(row:{id:number;label:string}){return row.label||`표시 이름 없음 (계정 ${row.id})`;}
function text(value:string,maxScalars:number,maxBytes:number){return value.isWellFormed()&&Array.from(value).length<=maxScalars&&new TextEncoder().encode(value).byteLength<=maxBytes;}
function allowed(page:ClientAccountPage,id:number){const row=page.clients.find(row=>row.id===id);return row&&!row.disabled&&row.id!==page.actor.id&&row.protectedReasons.length===0?row:null;}
/** Password-free local review; an explicit trusted caller may connect the existing confirmation. */
export function ClientAccountDraft({page,scopeToken,ready=false,onConfirm,onComplete}:Props){
 let receipt:ClientAccountPage|null=null,fingerprint:string|null=null;try{receipt=pageValue(page);fingerprint=JSON.stringify(receipt);}catch{}
 const frame:Frame={source:page,scope:scopeToken,fingerprint,ready,confirm:onConfirm,complete:onComplete},latest=useRef(frame);latest.current=frame;
 const root=useRef<HTMLElement>(null),password=useRef<HTMLInputElement|null>(null),firstField=useRef<HTMLInputElement|HTMLSelectElement|null>(null),reviewTitle=useRef<HTMLHeadingElement>(null),createButton=useRef<HTMLButtonElement>(null),deleteButton=useRef<HTMLButtonElement>(null);
 const restoreFocus=useRef<'create'|'delete'|null>(null),composing=useRef(false),active=useRef<Draft|null>(null),[draft,setDraft]=useState<Draft|null>(null),[error,setError]=useState<string|null>(null);
 function clearPassword(){if(password.current)password.current.value='';}
 const bindPassword=useCallback((node:HTMLInputElement|null)=>{if(node)password.current=node;else if(password.current)password.current.value='';},[]);
 function same(expected:Frame){try{return expected.source===latest.current.source&&expected.scope===latest.current.scope&&expected.ready===latest.current.ready&&expected.confirm===latest.current.confirm&&expected.complete===latest.current.complete&&expected.fingerprint!==null&&expected.fingerprint===latest.current.fingerprint&&JSON.stringify(pageValue(latest.current.source))===expected.fingerprint;}catch{return false;}}
 function usable(){return !!root.current?.isConnected&&!root.current.closest('[inert], [aria-disabled="true"]');}
 function current(expected:Draft){if(active.current!==expected)return false;if(!same(expected.frame)){clearPassword();active.current=null;setDraft(null);setError('계정 목록을 다시 확인해 주세요.');return false;}return usable()&&receipt?.delegation[expected.operation]===true;}
 useLayoutEffect(()=>{clearPassword();active.current=null;restoreFocus.current=null;composing.current=false;setDraft(null);setError(null);return()=>{clearPassword();active.current=null;};},[page,scopeToken,fingerprint,ready,onConfirm,onComplete]);
 const visible=draft&&same(draft.frame)?draft:null;
 useLayoutEffect(()=>{if(visible&&current(visible)){if(visible.step==='confirm'){const expected=visible;queueMicrotask(()=>{if(current(expected)&&!composing.current)root.current?.querySelector<HTMLInputElement>('.client-account-confirmation input')?.focus();});}else(visible.step==='review'?reviewTitle.current:firstField.current)?.focus();}else if(!visible&&restoreFocus.current&&usable()){(restoreFocus.current==='create'?createButton.current:deleteButton.current)?.focus();restoreFocus.current=null;}},[visible?.step,visible?.mutationId]);
 function start(operation:'create'|'delete'){
  if(!receipt||!same(frame)||!usable()||composing.current||active.current||receipt.delegation[operation]!==true||operation==='delete'&&!receipt.clients.some(row=>allowed(receipt!,row.id)))return;
  try{const mutationId=crypto.randomUUID();if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(mutationId))throw new Error();
   const next:Draft={frame,operation,mutationId,step:'form',login:'',displayName:'',target:''};active.current=next;setDraft(next);setError(null);
  }catch{setError('변경안을 준비하지 못했습니다. 다시 시도해 주세요.');}
 }
 function change(expected:Draft,values:Partial<Pick<Draft,'login'|'displayName'|'target'>>){if(!current(expected))return;const next={...expected,...values};active.current=next;setDraft(next);setError(null);}
 function review(expected:Draft){
  if(!current(expected)||composing.current||expected.step!=='form'||!receipt)return;
  if(expected.operation==='create'){
   if(!/^[a-z0-9][a-z0-9._-]{2,59}$/.test(expected.login)){setError('사용자명은 소문자 영문·숫자로 시작하는 3~60자의 영문·숫자·점·밑줄·하이픈으로 입력해 주세요.');return;}
   if(!expected.displayName||!text(expected.displayName,250,1000)||/[\u0000-\u001f\u007f]/.test(expected.displayName)){setError('표시 이름은 제어 문자 없이 1~250자로 입력해 주세요.');return;}
   // Credential stays solely in the input DOM; it never enters React state/review.
   const value=password.current?.value??'';if(!value||!text(value,4096,4096)){setError('새 계정 비밀번호는 비어 있지 않은 4096바이트 이내의 값으로 입력해 주세요.');return;}
  }else if(!/^[1-9][0-9]*$/.test(expected.target)||!Number.isSafeInteger(Number(expected.target))||!allowed(receipt,Number(expected.target))){setError('현재 비활성화 가능한 계정을 선택해 주세요.');return;}
  // Create this receipt once at the review boundary. Re-renders must not reset the credential DOM.
  const patch:ClientAccountReviewedPatch=expected.operation==='create'?{operation:'create',version:receipt.version,mutationId:expected.mutationId,login:expected.login,displayName:expected.displayName}:{operation:'delete',version:receipt.version,mutationId:expected.mutationId,targetId:Number(expected.target)};
  const reviewed={snapshot:JSON.parse(JSON.stringify(receipt)) as ClientAccountPage,patch};
  clearPassword();const next={...expected,step:'review' as const,reviewed};active.current=next;setDraft(next);setError(null);
 }
 function back(expected:Draft){if(!current(expected)||composing.current)return;clearPassword();const next={...expected,step:'form' as const};active.current=next;setDraft(next);setError(null);}
 function cancel(expected:Draft){if(active.current!==expected||!same(expected.frame)||!usable())return;clearPassword();active.current=null;setDraft(null);setError(null);composing.current=false;restoreFocus.current=expected.operation;}
 function confirmation(expected:Draft){if(!current(expected)||composing.current||!ready||!onConfirm||expected.step!=='review'||!expected.reviewed)return;const next={...expected,step:'confirm' as const};active.current=next;setDraft(next);setError(null);}
 function complete(expected:Draft,result:ClientAccountMutationResult){if(!current(expected)||composing.current||expected.step!=='confirm'||!ready||!onConfirm)return;clearPassword();active.current=null;setDraft(null);setError(null);restoreFocus.current=expected.operation;try{onComplete?.(result);}catch{}}
 if(!receipt)return null;
 const target=visible?.operation==='delete'?allowed(receipt,Number(visible.target)):null;
 return <section ref={root} className="client-account-draft" aria-label="계정 변경안 검토" onCompositionStartCapture={()=>{composing.current=true;}} onCompositionEndCapture={()=>{composing.current=false;}} onKeyDownCapture={event=>{if(event.key==='Enter'&&(composing.current||event.nativeEvent.isComposing||event.keyCode===229))event.preventDefault();}}>
  <h3>계정 변경안 검토</h3><p>{ready&&onConfirm?'현재 위임 범위에서 변경안을 검토한 뒤 권한과 비밀번호를 다시 확인합니다.':'현재 위임 범위에서 변경안을 작성하고 검토할 수 있습니다. 아직 계정을 변경하지 않습니다.'}</p>
  {!visible&&<div className="client-account-draft__actions">{receipt.delegation.create&&<button ref={createButton} type="button" onClick={()=>start('create')}>생성 변경안 작성</button>}{receipt.delegation.delete&&<button ref={deleteButton} type="button" disabled={!receipt.clients.some(row=>allowed(receipt!,row.id))} onClick={()=>start('delete')}>비활성화 변경안 작성</button>}{!receipt.delegation.create&&!receipt.delegation.delete&&<p>현재 계정에는 계정 생성·삭제 위임이 없습니다.</p>}</div>}
  {error&&<p role="alert">{error}</p>}
  {visible?.step==='form'&&<form autoComplete="off" onSubmit={event=>{event.preventDefault();review(visible);}}>
   {visible.operation==='create'?<><label>사용자명<input ref={node=>{firstField.current=node;}} value={visible.login} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={event=>change(visible,{login:event.target.value})}/></label><label>표시 이름<input value={visible.displayName} autoComplete="off" onChange={event=>change(visible,{displayName:event.target.value})}/></label><label>새 계정 비밀번호<input type="password" autoComplete="off" ref={bindPassword}/></label><p>새 계정 비밀번호는 검토를 열 때 비워집니다. 다시 편집할 때 다시 입력해 주세요. 재인증 비밀번호는 실제 저장 단계에서 확인합니다.</p></>:<label>비활성화할 클라이언트 계정<select ref={node=>{firstField.current=node;}} value={visible.target} onChange={event=>change(visible,{target:event.target.value})}><option value="">계정을 선택해 주세요</option>{receipt.clients.map(row=><option key={row.id} value={row.id} disabled={!allowed(receipt!,row.id)}>{shown(row)}{row.disabled?' — 비활성':row.protectedReasons.length?' — '+row.protectedReasons.map(reason=>protectionLabels[reason]).join(', '):''}</option>)}</select></label>}
   <div className="client-account-draft__actions"><button type="submit">변경안 검토</button><button type="button" onClick={()=>cancel(visible)}>취소</button></div>
  </form>}
  {visible?.step==='review'&&<section aria-label={visible.operation==='create'?'계정 생성 변경안':'계정 비활성화 변경안'}><h4 ref={reviewTitle} tabIndex={-1}>{visible.operation==='create'?'계정 생성 변경안 검토':'계정 비활성화 변경안 검토'}</h4><dl>{visible.operation==='create'?<><dt>사용자명</dt><dd>{visible.login}</dd><dt>표시 이름</dt><dd>{visible.displayName}</dd></>:<><dt>비활성화할 계정</dt><dd>{target?shown(target):'현재 대상을 다시 확인해 주세요.'}</dd></>}</dl><p>아직 저장되지 않았습니다.</p>{visible.operation==='delete'&&<p>로그인 접근 차단, 작성 자료는 보존됩니다.</p>}<p>현재 권한과 계정 상태를 실제 저장 단계에서 다시 확인합니다.</p><div className="client-account-draft__actions">{ready&&onConfirm&&<button type="button" onClick={()=>confirmation(visible)}>저장 확인</button>}<button type="button" onClick={()=>back(visible)}>다시 편집</button><button type="button" onClick={()=>cancel(visible)}>검토 닫기</button></div></section>}
  {visible?.step==='confirm'&&visible.reviewed&&ready&&onConfirm&&<ClientAccountConfirmation page={receipt} scopeToken={scopeToken} reviewed={visible.reviewed} ready={ready} onConfirm={onConfirm} onComplete={result=>complete(visible,result)} onCancel={()=>cancel(visible)}/>}
 </section>;
}
