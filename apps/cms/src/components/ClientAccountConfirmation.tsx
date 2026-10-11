'use client';
import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {MAX_CLIENT_ACCOUNTS,type ClientAccountPage,type ClientAccountDelegation} from '@/contracts/client-accounts';
import type {ClientAccountChangeInput,ClientAccountCreateInput,ClientAccountDeleteInput} from '@/contracts/client-account-change';
import type {ClientAccountMutationResult} from '@/contracts/client-account-mutation';
import './client-account-confirmation.css';
const protectionLabels={self:'자기 계정 보호',last_account_manager:'마지막 계정 관리 담당자 보호'};
function exact(value:unknown,keys:string[]):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Reflect.ownKeys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));}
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

export type ClientAccountReviewedPatch=Omit<ClientAccountCreateInput,'password'|'reauthPassword'>|Omit<ClientAccountDeleteInput,'reauthPassword'>;
export type ClientAccountConfirmationProps={page:ClientAccountPage;scopeToken:unknown;reviewed:{snapshot:ClientAccountPage;patch:ClientAccountReviewedPatch};ready:boolean;onConfirm?:(input:ClientAccountChangeInput,signal:AbortSignal)=>Promise<ClientAccountMutationResult>;onComplete?:(result:ClientAccountMutationResult)=>void;onCancel?:()=>void};
type Frame={props:ClientAccountConfirmationProps;fingerprint:string|null};
type Flight={frame:Frame;controller:AbortController;timer:ReturnType<typeof setTimeout>|null;finish:()=>void};
const hash=(v:unknown):v is string=>typeof v==='string'&&/^sha256:[a-f0-9]{64}$/.test(v);
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
function text(v:unknown,max:number,bytes:number,min=0):v is string{return typeof v==='string'&&v.isWellFormed()&&Array.from(v).length>=min&&Array.from(v).length<=max&&new TextEncoder().encode(v).byteLength<=bytes;}
function canonical(v:unknown):string{if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(key=>JSON.stringify(key)+':'+canonical((v as Record<string,unknown>)[key])).join(',')+'}';return JSON.stringify(v);}
function proof(p:ClientAccountConfirmationProps):{page:ClientAccountPage;patch:ClientAccountReviewedPatch;fingerprint:string}{
 const page=pageValue(p.page);if(!exact(p.reviewed,['snapshot','patch']))throw new Error();const reviewed=pageValue(p.reviewed.snapshot);
 if(canonical(page)!==canonical(reviewed))throw new Error();const patch=p.reviewed.patch;
 if(!exact(patch,patch?.operation==='create'?['operation','version','mutationId','login','displayName']:['operation','version','mutationId','targetId'])||!hash(patch.version)||patch.version!==page.version||!uuid(patch.mutationId)||(patch.operation!=='create'&&patch.operation!=='delete')||!page.delegation[patch.operation])throw new Error();
 if(patch.operation==='create'){if(typeof patch.login!=='string'||!/^[a-z0-9][a-z0-9._-]{2,59}$/.test(patch.login)||!text(patch.displayName,250,1000,1)||/[\u0000-\u001f\u007f]/.test(patch.displayName))throw new Error();}
 else{const target=page.clients.find(row=>row.id===patch.targetId);if(!identity(patch.targetId)||patch.targetId===page.actor.id||!target||target.disabled||target.protectedReasons.length)throw new Error();}
 return {page,patch,fingerprint:canonical({page,patch})};
}
function receipt(value:unknown,page:ClientAccountPage,patch:ClientAccountReviewedPatch):ClientAccountMutationResult{
 if(!exact(value,['actorId','operation','targetId','version','mutationId','replayed'])||value.actorId!==page.actor.id||value.operation!==patch.operation||!identity(value.targetId)||value.targetId===page.actor.id||!hash(value.version)||value.version===patch.version||value.mutationId!==patch.mutationId||typeof value.replayed!=='boolean'||(patch.operation==='delete'?value.targetId!==patch.targetId:page.clients.some(row=>row.id===value.targetId)))throw new Error();
 return {actorId:page.actor.id,operation:patch.operation,targetId:value.targetId,version:value.version,mutationId:patch.mutationId,replayed:value.replayed};
}
/** Explicit caller readiness, not persistent authority or a runtime write gate. */
export function ClientAccountConfirmation(props:ClientAccountConfirmationProps){
 let checked:ReturnType<typeof proof>|null=null;try{checked=proof(props);}catch{}
 const frame:Frame={props,fingerprint:checked?.fingerprint??null},latest=useRef(frame);latest.current=frame;
 const root=useRef<HTMLElement>(null),newPassword=useRef<HTMLInputElement|null>(null),reauth=useRef<HTMLInputElement|null>(null),composing=useRef(false),alive=useRef(false),flight=useRef<Flight|null>(null),spent=useRef(new Set<string>());
 const [mounted,setMounted]=useState(false),[phase,setPhase]=useState<'idle'|'pending'|'succeeded'|'failed'|'discarded'|'cancelled'>('idle'),[message,setMessage]=useState<string|null>(null);
 const clear=useCallback(()=>{if(newPassword.current)newPassword.current.value='';if(reauth.current)reauth.current.value='';},[]);
 const bindNew=useCallback((node:HTMLInputElement|null)=>{if(node)newPassword.current=node;else if(newPassword.current)newPassword.current.value='';},[]);
 const bindReauth=useCallback((node:HTMLInputElement|null)=>{if(node)reauth.current=node;else if(reauth.current)reauth.current.value='';},[]);
 function stop(){const item=flight.current;flight.current=null;if(item){if(item.timer)clearTimeout(item.timer);item.controller.abort();item.finish();}}
 function current(expected:Frame):boolean{
  const p=latest.current.props;
  if(!alive.current||!root.current?.isConnected||root.current.closest('[inert], [aria-disabled="true"]')||p.page!==expected.props.page||p.reviewed!==expected.props.reviewed||p.scopeToken!==expected.props.scopeToken||p.ready!==true||p.onConfirm!==expected.props.onConfirm||typeof p.onConfirm!=='function'||!expected.fingerprint)return false;
  try{return proof(p).fingerprint===expected.fingerprint;}catch{return false;}
 }
 function discard(){clear();stop();if(alive.current){setPhase('discarded');setMessage('계정 목록을 새로 확인한 뒤 변경안을 다시 검토해 주세요.');}}
 useLayoutEffect(()=>{alive.current=true;setMounted(true);clear();composing.current=false;setPhase('idle');setMessage(null);return()=>{alive.current=false;clear();stop();};},[props.page,props.reviewed,props.scopeToken,props.ready,props.onConfirm,frame.fingerprint,clear]);
 const canSubmit=mounted&&checked&&props.ready===true&&typeof props.onConfirm==='function'&&phase==='idle'&&!spent.current.has(checked.patch.mutationId);
 async function confirm(){
  if(composing.current||flight.current||phase!=='idle'||!canSubmit)return;
  if(!current(frame)){discard();return;}
  let currentProof:ReturnType<typeof proof>;try{currentProof=proof(latest.current.props);}catch{discard();return;}
  const actorPassword=reauth.current?.value??'',password=newPassword.current?.value??'';
  if(!text(actorPassword,4096,4096,1)||currentProof.patch.operation==='create'&&!text(password,4096,4096,1)){clear();setMessage('비밀번호는 비어 있지 않은 4096바이트 이내의 값으로 다시 입력해 주세요.');return;}
  // Credentials exist only in this trusted invocation; no React state or retained request payload.
  const input:ClientAccountChangeInput=currentProof.patch.operation==='create'?{...currentProof.patch,password,reauthPassword:actorPassword}:{...currentProof.patch,reauthPassword:actorPassword};
  if(new TextEncoder().encode(JSON.stringify(input)).byteLength>32768){clear();setMessage('입력한 비밀번호의 전체 크기를 줄인 뒤 다시 확인해 주세요.');return;}
  if(!current(frame)){discard();return;}
  const controller=new AbortController();let finish!:()=>void;const interrupted=new Promise<null>(resolve=>{finish=()=>resolve(null);});
  const item:Flight={frame,controller,timer:null,finish};flight.current=item;spent.current.add(currentProof.patch.mutationId);clear();setMessage(null);setPhase('pending');
  item.timer=setTimeout(()=>{if(flight.current!==item)return;stop();if(alive.current){setPhase(current(frame)?'failed':'discarded');setMessage('처리 결과를 확인하지 못했습니다. 계정 목록을 새로 확인한 뒤 변경안을 다시 검토해 주세요.');}},45000);
  try{
   const value=await Promise.race([Promise.resolve(props.onConfirm!(input,controller.signal)).then(result=>({result})),interrupted]);
   if(flight.current!==item||controller.signal.aborted||!current(frame)){if(flight.current===item)discard();return;}
   if(!value)return;const safe=receipt(value.result,currentProof.page,currentProof.patch);
   if(!current(frame)){discard();return;}
   stop();setPhase('succeeded');setMessage(null);try{latest.current.props.onComplete?.(safe);}catch{/* A caller exception cannot expose credentials or trigger another mutation. */}
  }catch{
   if(flight.current!==item)return;const authorized=current(frame);stop();if(!alive.current)return;
   setPhase(authorized?'failed':'discarded');setMessage('처리 결과를 확인하지 못했습니다. 계정 목록을 새로 확인한 뒤 변경안을 다시 검토해 주세요.');
  }
 }
 function cancel(){if(!alive.current||phase==='cancelled'||!root.current?.isConnected||root.current.closest('[inert], [aria-disabled="true"]'))return;if(!checked||!current(frame)&&props.ready){discard();return;}clear();stop();setPhase('cancelled');setMessage(null);try{latest.current.props.onCancel?.();}catch{}}
 if(!checked)return <section className="client-account-confirmation" aria-label="계정 저장 확인"><p role="alert">계정 목록을 새로 확인한 뒤 변경안을 다시 검토해 주세요.</p></section>;
 const {patch,page}=checked,target=patch.operation==='delete'?page.clients.find(row=>row.id===patch.targetId):null;
 return <section ref={root} className="client-account-confirmation" aria-label="계정 저장 확인" aria-busy={phase==='pending'} onCompositionStartCapture={()=>{composing.current=true;}} onCompositionEndCapture={()=>{composing.current=false;}} onKeyDownCapture={event=>{if(event.key==='Enter'&&(composing.current||event.nativeEvent.isComposing||event.keyCode===229))event.preventDefault();}}>
  <h3>{patch.operation==='create'?'계정 생성 확인':'계정 비활성화 확인'}</h3><dl>{patch.operation==='create'?<><dt>사용자명</dt><dd>{patch.login}</dd><dt>표시 이름</dt><dd>{patch.displayName}</dd></>:<><dt>비활성화할 계정</dt><dd>{target?.label||`표시 이름 없음 (계정 ${patch.operation==='delete'?patch.targetId:''})`}</dd></>}</dl>
  {patch.operation==='delete'&&<p>로그인 접근 차단, 작성 자료는 보존됩니다.</p>}
  {phase==='idle'&&<p>아직 저장되지 않았습니다.</p>}
  {canSubmit&&<form aria-label="계정 변경 저장 확인" autoComplete="off" onSubmit={event=>{event.preventDefault();void confirm();}}>
   {patch.operation==='create'&&<><label>새 계정 비밀번호<input ref={bindNew} type="password" autoComplete="off"/></label><p>새로 만들 계정에 사용할 비밀번호를 다시 입력해 주세요.</p></>}
   <label>현재 내 계정 비밀번호<input ref={bindReauth} type="password" autoComplete="off"/></label><p>현재 로그인한 내 계정의 비밀번호로 다시 확인합니다.</p>
   <button type="submit">{patch.operation==='create'?'계정 생성 저장':'계정 비활성화 저장'}</button>
  </form>}
  {phase==='pending'&&<p role="status"><span className="client-account-confirmation__spinner" aria-hidden="true"/>계정 변경을 처리하고 있습니다.</p>}
  {phase==='succeeded'&&<p role="status">계정 변경이 확인되었습니다.</p>}
  {message&&<p role="alert">{message}</p>}
  {!canSubmit&&phase==='idle'&&<p>저장 준비가 끝나면 비밀번호를 다시 확인합니다.</p>}
  {phase!=='succeeded'&&phase!=='cancelled'&&<button type="button" onClick={cancel}>취소</button>}
 </section>;
}
