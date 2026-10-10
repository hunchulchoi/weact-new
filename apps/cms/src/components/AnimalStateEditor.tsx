'use client';
import {useId,useLayoutEffect,useRef,useState} from 'react';
import type {DomainAnimalDetail} from '@/contracts/domain-animals';
import {MAX_ANIMAL_MUTATION_VERSION} from '@/contracts/domain-animal-mutation';
import {animalStateMutationInput,canChangeAnimalState,normalizeAnimalStateReason,type AnimalStateMutationInput} from '@/contracts/domain-animal-state';
import {animalStateEffects,animalStateJson,animalStateResult} from '@/lib/animal-state-result';
import './animal-state-editor.css';
type Axis='adoption'|'application';
type Props={detail:DomainAnimalDetail;scopeKey?:string;blocked?:boolean;onSaved:(value:DomainAnimalDetail)=>void;onAuthorityDenied:(status:401|403)=>void;onBusyChange?:(busy:boolean)=>void;onDirtyChange?:(dirty:boolean)=>void;onCompositionChange?:(composing:boolean)=>void};
const LABELS={adoption:{available:'입양 가능',adopted:'입양 완료'},application:{open:'접수 중',under_review:'심사 중',closed:'마감'}};
const names={adoption:'입양 상태',application:'입양 신청 상태'};
class StateFailure extends Error{constructor(readonly status:number){super('Animal state request failed');}}
function label(axis:Axis,value:string){return (LABELS[axis] as Record<string,string>)[value]??value;}
async function sendState(owner:DomainAnimalDetail,input:AnimalStateMutationInput,controller:AbortController):Promise<DomainAnimalDetail>{
 const signal=controller.signal;let timer:ReturnType<typeof setTimeout>|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,response:Response|undefined;
 let rejectAbort!:(error:StateFailure)=>void;
 const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
 const abort=()=>rejectAbort(new StateFailure(503));signal.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>controller.abort(),45000);
 const operation=(async()=>{
  if(signal.aborted)throw new StateFailure(503);
  response=await fetch('/api/cms/animals/'+owner.id+'/state',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(input)});
  if(signal.aborted)throw new StateFailure(503);
  if(response.status!==200)throw new StateFailure(response.status);
  if(response.redirected||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('Content-Type')??'')||!response.body)throw new StateFailure(503);
  const encoding=response.headers.get('Content-Encoding')?.trim().toLowerCase(),length=response.headers.get('Content-Length');
  if(encoding&&!['identity','gzip','br','deflate'].includes(encoding)||length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>4*1024*1024))throw new StateFailure(503);
  reader=response.body.getReader();const chunks:Uint8Array[]=[];let size=0;
  for(;;){if(signal.aborted)throw new StateFailure(503);const part=await reader.read();if(signal.aborted)throw new StateFailure(503);if(part.done)break;size+=part.value.byteLength;if(size>4*1024*1024||(!encoding||encoding==='identity')&&length!==null&&size>Number(length))throw new StateFailure(503);chunks.push(part.value.slice());}
  if((!encoding||encoding==='identity')&&length!==null&&size!==Number(length))throw new StateFailure(503);
  const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
  const saved=animalStateResult(animalStateJson(bytes),owner,input);
  if(!canChangeAnimalState(saved.canChangeState,input.axis))throw new StateFailure(403);
  return saved;
 })();
 try{return await Promise.race([operation,aborted]);}
 finally{
  clearTimeout(timer);signal.removeEventListener('abort',abort);
  if(reader){try{void reader.cancel().catch(()=>{});}catch{}try{reader.releaseLock();}catch{}}
  else if(response?.body){try{void response.body.cancel().catch(()=>{});}catch{}}
  // A fetch which ignores abort can resolve after this finally; consume no late receipt.
  if(signal.aborted)void operation.catch(()=>{}).finally(()=>{if(response?.body&&!reader){try{void response.body.cancel().catch(()=>{});}catch{}}});
 }
}
export function AnimalStateEditor({detail,scopeKey='',blocked=false,onSaved,onAuthorityDenied,onBusyChange,onDirtyChange,onCompositionChange}:Props){
 const firstAxis:Axis=canChangeAnimalState(detail.canChangeState,'adoption')?'adoption':'application';
 const identity=scopeKey+':'+JSON.stringify(detail);
 const live=useRef({identity,blocked});live.current={identity,blocked};
 const callbacks=useRef({onSaved,onAuthorityDenied,onBusyChange,onDirtyChange,onCompositionChange});callbacks.current={onSaved,onAuthorityDenied,onBusyChange,onDirtyChange,onCompositionChange};
 const [axis,setAxis]=useState<Axis>(firstAxis),[value,setValue]=useState<string>(detail[firstAxis]),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[composing,setComposing]=useState(false),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[dialog,setDialog]=useState(false),[conflict,setConflict]=useState(false),[denied,setDenied]=useState(false),[retry,setRetry]=useState(false),[completed,setCompleted]=useState(false);
 const generation=useRef(0),pending=useRef(false),composition=useRef(false),controller=useRef<AbortController|null>(null),attempt=useRef<AnimalStateMutationInput|null>(null),form=useRef<HTMLFormElement>(null),confirmButton=useRef<HTMLButtonElement>(null),cancelButton=useRef<HTMLButtonElement>(null),saveButton=useRef<HTMLButtonElement>(null),titleId=useId(),reasonId=useId();
 useLayoutEffect(()=>{
  generation.current++;controller.current?.abort();controller.current=null;pending.current=false;composition.current=false;attempt.current=null;
  setAxis(firstAxis);setValue(detail[firstAxis]);setReason('');setBusy(false);setComposing(false);setError(null);setNotice(null);setDialog(false);setConflict(false);setDenied(false);setRetry(false);setCompleted(false);
  callbacks.current.onBusyChange?.(false);callbacks.current.onDirtyChange?.(false);callbacks.current.onCompositionChange?.(false);
  return()=>{generation.current++;controller.current?.abort();pending.current=false;callbacks.current.onBusyChange?.(false);callbacks.current.onDirtyChange?.(false);callbacks.current.onCompositionChange?.(false);};
 },[identity]);
 useLayoutEffect(()=>{if(dialog)cancelButton.current?.focus();},[dialog]);
 const versionWritable=Number.isSafeInteger(detail.version)&&detail.version>=1&&detail.version<=MAX_ANIMAL_MUTATION_VERSION;
 const available=()=>versionWritable&&!live.current.blocked&&!pending.current&&!composition.current&&!conflict&&!denied&&!completed&&canChangeAnimalState(detail.canChangeState,axis)&&!form.current?.closest('[inert], [aria-disabled="true"]');
 const effect=animalStateEffects(detail,{axis,value} as AnimalStateMutationInput),noChange=effect.adoption===detail.adoption&&effect.application===detail.application;
 const dirty=(nextAxis:Axis,nextValue:string,nextReason:string)=>{callbacks.current.onDirtyChange?.(nextValue!==detail[nextAxis]||nextReason!=='');attempt.current=null;setRetry(false);setError(null);setNotice(null);};
 function openConfirm(){if(!available()||noChange)return;try{normalizeAnimalStateReason(reason);}catch{setError('변경 사유를 제어 문자 없이 1~500자로 입력해 주세요.');return;}setDialog(true);}
 function cancel(){if(pending.current)return;setDialog(false);confirmButton.current?.focus();}
 async function submit(replaying=false){
  if(!available()||!replaying&&(!dialog||noChange))return;
  let payload:AnimalStateMutationInput;
  try{payload=replaying&&attempt.current?attempt.current:animalStateMutationInput({version:detail.version,axis,value,reason,mutationId:crypto.randomUUID()});}catch{setDialog(false);setError('변경 사유를 제어 문자 없이 1~500자로 입력해 주세요.');return;}
  attempt.current=payload;const epoch=++generation.current,expected=identity,requestController=new AbortController();controller.current=requestController;pending.current=true;callbacks.current.onBusyChange?.(true);setBusy(true);setDialog(false);setError(null);setNotice(null);
  const active=()=>generation.current===epoch&&live.current.identity===expected;
  try{
   const saved=await sendState(detail,payload,requestController);if(!active()||requestController.signal.aborted)return;
   if(live.current.blocked||composition.current||form.current?.closest('[inert], [aria-disabled="true"]')){setRetry(true);setError('화면이 비활성 상태여서 저장 결과를 적용하지 않았습니다. 입력을 유지했습니다. 다시 확인해 주세요.');return;}
   setNotice('상태를 저장했습니다.');setRetry(false);setCompleted(true);attempt.current=null;callbacks.current.onDirtyChange?.(false);callbacks.current.onSaved(saved);
  }catch(error){
   if(!active())return;const status=error instanceof StateFailure?error.status:503;
   if(status===401||status===403){setDenied(true);callbacks.current.onDirtyChange?.(false);callbacks.current.onAuthorityDenied(status);setError(status===401?'로그인이 필요합니다.':'개체 상태를 변경할 권한이 없습니다.');}
   else if(status===409){setConflict(true);setRetry(false);setError('기록이 변경되었습니다. 입력은 유지됩니다. 상세를 다시 불러와 확인해 주세요.');}
   else if(status===400||status===422){setRetry(false);setError(status===422?'현재 상태에서 적용할 변경이 없습니다. 선택한 상태와 사유를 확인해 주세요.':'상태와 변경 사유를 확인해 주세요.');}
   else {setRetry(true);setError('상태를 저장하지 못했습니다. 입력을 유지했습니다. 다시 시도해 주세요.');}
  }finally{if(active()){pending.current=false;controller.current=null;callbacks.current.onBusyChange?.(false);setBusy(false);}}
 }
 if(!canChangeAnimalState(detail.canChangeState,'adoption')&&!canChangeAnimalState(detail.canChangeState,'application'))return null;
 if(denied)return <p role="alert">{error}</p>;
 return <section className="animal-state-editor" aria-label="개체 상태 변경"><h3>상태 변경</h3>
  <form ref={form} aria-label="개체 상태 변경" aria-busy={busy} onSubmit={event=>{event.preventDefault();openConfirm();}}>
   <label>변경할 상태<select aria-label="변경할 상태" value={axis} disabled={busy||blocked||dialog} onChange={event=>{const next=event.target.value as Axis;if(!canChangeAnimalState(detail.canChangeState,next))return;setAxis(next);setValue(detail[next]);dirty(next,detail[next],reason);}}>{(['adoption','application'] as const).filter(key=>canChangeAnimalState(detail.canChangeState,key)).map(key=><option key={key} value={key}>{names[key]}</option>)}</select></label>
   <label>새 상태<select aria-label="새 상태" value={value} disabled={busy||blocked||dialog} onChange={event=>{setValue(event.target.value);dirty(axis,event.target.value,reason);}}>{Object.entries(LABELS[axis]).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <label className="animal-state-editor__reason" htmlFor={reasonId}>변경 사유<textarea id={reasonId} maxLength={1000} value={reason} disabled={busy||blocked||dialog} onChange={event=>{setReason(event.target.value);dirty(axis,value,event.target.value);}} onCompositionStart={()=>{composition.current=true;setComposing(true);callbacks.current.onCompositionChange?.(true);}} onCompositionEnd={()=>{composition.current=false;setComposing(false);callbacks.current.onCompositionChange?.(false);}}/></label>
   <p className="animal-state-editor__count">{Array.from(reason).length} / 500자</p>
   <button ref={confirmButton} type="submit" className="button" disabled={!versionWritable||busy||blocked||composing||conflict||completed||noChange}>상태 변경 확인</button>
   {retry&&<button type="button" className="button" disabled={!versionWritable||busy||blocked||composing} onClick={()=>void submit(true)}>상태 변경 다시 시도</button>}
  </form>
  {axis==='adoption'&&value==='adopted'&&<p>입양 완료로 변경하면 입양 신청이 마감됩니다.</p>}
  {busy&&<p role="status"><span className="animal-state-editor__spinner" aria-hidden="true"/>상태를 저장하는 중…</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {dialog&&<div className="animal-state-editor__backdrop"><div role="dialog" aria-modal="true" aria-labelledby={titleId} className="animal-state-editor__dialog" onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();cancel();}if(event.key==='Tab'){if(event.shiftKey&&document.activeElement===cancelButton.current){event.preventDefault();saveButton.current?.focus();}else if(!event.shiftKey&&document.activeElement===saveButton.current){event.preventDefault();cancelButton.current?.focus();}}}}><h4 id={titleId}>상태 변경 확인</h4><p>{names[axis]}: {label(axis,detail[axis])} → {label(axis,value)}</p>{effect.application!==detail.application&&axis!=='application'&&<p>입양 신청 상태: {label('application',detail.application)} → {label('application',effect.application)}</p>}<p className="animal-state-editor__text">{reason}</p><p>이름과 사진은 유지되며 변경 사유가 이력에 기록됩니다.</p><div><button ref={cancelButton} type="button" className="button" onClick={cancel}>취소</button><button ref={saveButton} type="button" className="button" disabled={blocked||composing||busy} onClick={()=>void submit()}>상태 변경 저장</button></div></div></div>}
 </section>;
}
