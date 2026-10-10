'use client';
import {useId,useLayoutEffect,useRef,useState} from 'react';
import {ANIMAL_NOTE_KEYS,ANIMAL_PUBLIC_TABS,ANIMAL_STATES,type DomainAnimalDetail} from '@/contracts/domain-animals';
import {MAX_ANIMAL_MUTATION_VERSION} from '@/contracts/domain-animal-mutation';
import {animalStateMutationInput,canChangeAnimalState,normalizeAnimalStateReason,type AnimalStateMutationInput} from '@/contracts/domain-animal-state';
import {animalStateAuthority,animalStateEffects,animalStateJson,animalStateResult} from '@/lib/animal-state-result';
import './animal-state-editor.css';
type Axis='adoption'|'application';
type Props={detail:DomainAnimalDetail;scopeKey?:string;blocked?:boolean;onSaved:(value:DomainAnimalDetail)=>void;onRebase?:(latest:DomainAnimalDetail,baseline:DomainAnimalDetail)=>boolean;onAuthorityDenied:(status:401|403)=>void;onBusyChange?:(busy:boolean)=>void;onDirtyChange?:(dirty:boolean)=>void;onCompositionChange?:(composing:boolean)=>void};
const LABELS={adoption:{available:'입양 가능',adopted:'입양 완료'},application:{open:'접수 중',under_review:'심사 중',closed:'마감'}};
const names={adoption:'입양 상태',application:'입양 신청 상태'};
class StateFailure extends Error{constructor(readonly status:number){super('Animal state request failed');}}
function label(axis:Axis,value:string){return (LABELS[axis] as Record<string,string>)[value]??value;}
async function stateRequest(path:string,input:AnimalStateMutationInput|null,controller:AbortController):Promise<unknown>{
 const signal=controller.signal;let timer:ReturnType<typeof setTimeout>|undefined,reader:ReadableStreamDefaultReader<Uint8Array>|undefined,response:Response|undefined;
 let rejectAbort!:(error:StateFailure)=>void;
 const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
 const abort=()=>rejectAbort(new StateFailure(503));signal.addEventListener('abort',abort,{once:true});timer=setTimeout(()=>controller.abort(),45000);
 const operation=(async()=>{
  if(signal.aborted)throw new StateFailure(503);
  response=await fetch(path,{method:input?'POST':'GET',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{...(input?{'Content-Type':'application/json'}:{}),Accept:'application/json'},...(input?{body:JSON.stringify(input)}:{})});
  if(signal.aborted)throw new StateFailure(503);
  if(response.status!==200)throw new StateFailure(response.status);
  if(response.redirected||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(response.headers.get('Content-Type')??'')||!response.body)throw new StateFailure(503);
  const encoding=response.headers.get('Content-Encoding')?.trim().toLowerCase(),length=response.headers.get('Content-Length');
  if(encoding&&!['identity','gzip','br','deflate'].includes(encoding)||length!==null&&(!/^(?:0|[1-9][0-9]*)$/.test(length)||Number(length)>4*1024*1024))throw new StateFailure(503);
  reader=response.body.getReader();const chunks:Uint8Array[]=[];let size=0;
  for(;;){if(signal.aborted)throw new StateFailure(503);const part=await reader.read();if(signal.aborted)throw new StateFailure(503);if(part.done)break;size+=part.value.byteLength;if(size>4*1024*1024||(!encoding||encoding==='identity')&&length!==null&&size>Number(length))throw new StateFailure(503);chunks.push(part.value.slice());}
  if((!encoding||encoding==='identity')&&length!==null&&size!==Number(length))throw new StateFailure(503);
  const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.byteLength;}
  return animalStateJson(bytes);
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
/** Fresh GET detail has a different version and may contain legitimate concurrent edits. */
function currentDetail(raw:unknown,id:string):DomainAnimalDetail{
 const invalid=()=>new StateFailure(503);
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw invalid();
 const v=raw as Record<string,unknown>,keys=['id','version','name','species','sex','protection','adoption','application','publication','isPublic','publicTab','updatedAt','canEdit','notes',...(Object.hasOwn(v,'canChangeState')?['canChangeState']:[])];
 if(Reflect.ownKeys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))throw invalid();
 const text=(value:unknown,chars:number,bytes:number)=>typeof value==='string'&&value.isWellFormed()&&Array.from(value).length<=chars&&new TextEncoder().encode(value).length<=bytes&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value);
 if(v.id!==id||!Number.isSafeInteger(v.version)||(v.version as number)<1||!text(v.name,120,480)||!(/[^ \t\r\n]/.test(v.name as string))||typeof v.species!=='string'||!/^[a-z][a-z0-9_-]{0,31}$/.test(v.species)||typeof v.canEdit!=='boolean'||!['male','female','unknown'].includes(v.sex as string))throw invalid();
 for(const key of ['protection','adoption','application','publication'] as const)if(!(ANIMAL_STATES[key] as readonly unknown[]).includes(v[key]))throw invalid();
 const isPublic=v.protection==='in_care'&&v.publication==='published';
 if(v.isPublic!==isPublic||(!isPublic?v.publicTab!==null:!(ANIMAL_PUBLIC_TABS as readonly unknown[]).includes(v.publicTab)))throw invalid();
 if(isPublic&&v.publicTab!=='honorary'&&v.publicTab!==(v.adoption==='adopted'?'adopted':v.application==='open'?'available':'preparing'))throw invalid();
 if(typeof v.updatedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{6})?Z$/.test(v.updatedAt))throw invalid();
 const date=new Date(v.updatedAt.slice(0,19)+'.000Z');if(!Number.isFinite(date.valueOf())||date.toISOString()!==v.updatedAt.slice(0,19)+'.000Z')throw invalid();
 if(!v.notes||typeof v.notes!=='object'||Array.isArray(v.notes)||Reflect.ownKeys(v.notes).length!==ANIMAL_NOTE_KEYS.length||ANIMAL_NOTE_KEYS.some(k=>!Object.hasOwn(v.notes as object,k)))throw invalid();
 for(const key of ANIMAL_NOTE_KEYS){const item=(v.notes as Record<string,unknown>)[key];if(item!==null&&!text(item,65535,65535))throw invalid();}
 if(Object.hasOwn(v,'canChangeState'))animalStateAuthority(v.canChangeState);
 return raw as DomainAnimalDetail;
}
export function AnimalStateEditor({detail,scopeKey='',blocked=false,onSaved,onRebase,onAuthorityDenied,onBusyChange,onDirtyChange,onCompositionChange}:Props){
 const firstAxis:Axis=canChangeAnimalState(detail.canChangeState,'adoption')?'adoption':'application';
 const identity=scopeKey+':'+JSON.stringify(detail);
 const live=useRef({identity,blocked});live.current={identity,blocked};
 const callbacks=useRef({onSaved,onRebase,onAuthorityDenied,onBusyChange,onDirtyChange,onCompositionChange});callbacks.current={onSaved,onRebase,onAuthorityDenied,onBusyChange,onDirtyChange,onCompositionChange};
 const [axis,setAxis]=useState<Axis>(firstAxis),[value,setValue]=useState<string>(detail[firstAxis]),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[composing,setComposing]=useState(false),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[dialog,setDialog]=useState(false),[conflict,setConflict]=useState(false),[denied,setDenied]=useState(false),[retry,setRetry]=useState(false),[completed,setCompleted]=useState(false);
 const [comparison,setComparison]=useState<DomainAnimalDetail|null>(null),[comparing,setComparing]=useState(false);
 const comparisonRef=useRef<DomainAnimalDetail|null>(null),accepted=useRef<{identity:string;axis:Axis;value:string;reason:string}|null>(null),compareButton=useRef<HTMLButtonElement>(null),reasonInput=useRef<HTMLTextAreaElement>(null);
 const generation=useRef(0),pending=useRef(false),composition=useRef(false),controller=useRef<AbortController|null>(null),attempt=useRef<AnimalStateMutationInput|null>(null),form=useRef<HTMLFormElement>(null),confirmButton=useRef<HTMLButtonElement>(null),cancelButton=useRef<HTMLButtonElement>(null),saveButton=useRef<HTMLButtonElement>(null),titleId=useId(),reasonId=useId();
 useLayoutEffect(()=>{
  generation.current++;controller.current?.abort();controller.current=null;pending.current=false;composition.current=false;attempt.current=null;
  const preserved=accepted.current?.identity===identity?accepted.current:null;accepted.current=null;comparisonRef.current=null;setComparison(null);setComparing(false);
  setAxis(preserved?.axis??firstAxis);setValue(preserved?.value??detail[firstAxis]);setReason(preserved?.reason??'');setBusy(false);setComposing(false);setError(null);setNotice(null);setDialog(false);setConflict(false);setDenied(false);setRetry(false);setCompleted(false);
  callbacks.current.onBusyChange?.(false);callbacks.current.onDirtyChange?.(Boolean(preserved&&(preserved.value!==detail[preserved.axis]||preserved.reason!=='')));callbacks.current.onCompositionChange?.(false);
  if(preserved)reasonInput.current?.focus();
  return()=>{generation.current++;controller.current?.abort();pending.current=false;callbacks.current.onBusyChange?.(false);callbacks.current.onDirtyChange?.(false);callbacks.current.onCompositionChange?.(false);};
 },[identity]);
 useLayoutEffect(()=>{if(dialog)cancelButton.current?.focus();},[dialog]);
 const versionWritable=Number.isSafeInteger(detail.version)&&detail.version>=1&&detail.version<=MAX_ANIMAL_MUTATION_VERSION;
 const available=()=>!comparisonRef.current&&versionWritable&&!live.current.blocked&&!pending.current&&!composition.current&&!conflict&&!denied&&!completed&&canChangeAnimalState(detail.canChangeState,axis)&&!form.current?.closest('[inert], [aria-disabled="true"]');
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
   const saved=animalStateResult(await stateRequest('/api/cms/animals/'+detail.id+'/state',payload,requestController),detail,payload);if(!canChangeAnimalState(saved.canChangeState,payload.axis))throw new StateFailure(403);if(!active()||requestController.signal.aborted)return;
   if(live.current.blocked||composition.current||form.current?.closest('[inert], [aria-disabled="true"]')){setRetry(true);setError('화면이 비활성 상태여서 저장 결과를 적용하지 않았습니다. 입력을 유지했습니다. 다시 확인해 주세요.');return;}
   setNotice('상태를 저장했습니다.');setRetry(false);setCompleted(true);attempt.current=null;callbacks.current.onDirtyChange?.(false);callbacks.current.onSaved(saved);
  }catch(error){
   if(!active())return;const status=error instanceof StateFailure?error.status:503;
   if(status===401||status===403){setDenied(true);callbacks.current.onDirtyChange?.(false);callbacks.current.onAuthorityDenied(status);setError(status===401?'로그인이 필요합니다.':'개체 상태를 변경할 권한이 없습니다.');}
   else if(status===409){setConflict(true);setRetry(false);setError('기록이 변경되었습니다. 입력은 유지됩니다. 최신 상태를 비교해 확인해 주세요.');}
   else if(status===400||status===422){setRetry(false);setError(status===422?'현재 상태에서 적용할 변경이 없습니다. 선택한 상태와 사유를 확인해 주세요.':'상태와 변경 사유를 확인해 주세요.');}
   else {setRetry(true);setError('상태를 저장하지 못했습니다. 입력을 유지했습니다. 다시 시도해 주세요.');}
  }finally{if(active()){pending.current=false;controller.current=null;callbacks.current.onBusyChange?.(false);setBusy(false);}}
 }
 const recoveryAvailable=()=>versionWritable&&conflict&&!live.current.blocked&&!pending.current&&!composition.current&&!denied&&!completed&&Boolean(callbacks.current.onRebase)&&canChangeAnimalState(detail.canChangeState,axis)&&!form.current?.closest('[inert], [aria-disabled="true"]');
 async function compare(){
  if(!recoveryAvailable())return;
  const epoch=++generation.current,expected=identity,requestController=new AbortController();controller.current=requestController;pending.current=true;setBusy(true);setComparing(true);setError(null);callbacks.current.onBusyChange?.(true);comparisonRef.current=null;setComparison(null);
  const active=()=>generation.current===epoch&&live.current.identity===expected;
  try{
   const fresh=currentDetail(await stateRequest('/api/cms/animals/'+detail.id,null,requestController),detail.id);
   if(!active()||requestController.signal.aborted)return;
   if(live.current.blocked||composition.current||form.current?.closest('[inert], [aria-disabled="true"]'))throw new StateFailure(503);
   if(!canChangeAnimalState(fresh.canChangeState,axis))throw new StateFailure(403);
   if(fresh.version<=detail.version||fresh.version>MAX_ANIMAL_MUTATION_VERSION)throw new StateFailure(409);
   comparisonRef.current=fresh;setComparison(fresh);
  }catch(error){if(!active())return;const status=error instanceof StateFailure?error.status:503;
   if(status===401||status===403){setDenied(true);setError(status===401?'로그인이 필요합니다.':'개체 상태를 변경할 권한이 없습니다.');callbacks.current.onDirtyChange?.(false);callbacks.current.onAuthorityDenied(status);}
   else setError(status===409?'최신 기록 버전을 확인하지 못했습니다. 입력을 유지했습니다. 다시 비교해 주세요.':'최신 상태를 불러오지 못했습니다. 입력을 유지했습니다. 다시 비교해 주세요.');
  }finally{if(active()){controller.current=null;pending.current=false;setBusy(false);setComparing(false);callbacks.current.onBusyChange?.(false);}}
 }
 function closeComparison(){if(pending.current)return;comparisonRef.current=null;setComparison(null);compareButton.current?.focus();}
 function adopt(){
  const fresh=comparisonRef.current;if(!fresh||!recoveryAvailable()||!canChangeAnimalState(fresh.canChangeState,axis))return;
  const expected=identity,epoch=generation.current;
  if(!window.confirm('최신 상태를 기준으로 선택한 상태와 사유를 유지해 다시 편집할까요? 아직 저장하지 않습니다.'))return;
  if(generation.current!==epoch||live.current.identity!==expected||comparisonRef.current!==fresh||!recoveryAvailable())return;
  accepted.current={identity:scopeKey+':'+JSON.stringify(fresh),axis,value,reason};
  comparisonRef.current=null;setComparison(null);
  if(!callbacks.current.onRebase?.(fresh,detail)){accepted.current=null;setError('현재 상세가 변경되었습니다. 입력을 유지했습니다. 다시 비교해 주세요.');}
 }
 if(!canChangeAnimalState(detail.canChangeState,'adoption')&&!canChangeAnimalState(detail.canChangeState,'application'))return null;
 if(denied)return <p role="alert">{error}</p>;
 return <section className="animal-state-editor" aria-label="개체 상태 변경"><h3>상태 변경</h3>
  <form ref={form} aria-label="개체 상태 변경" aria-busy={busy} onSubmit={event=>{event.preventDefault();openConfirm();}}>
   <label>변경할 상태<select aria-label="변경할 상태" value={axis} disabled={busy||blocked||dialog||Boolean(comparison)} onChange={event=>{const next=event.target.value as Axis;if(!canChangeAnimalState(detail.canChangeState,next))return;setAxis(next);setValue(detail[next]);dirty(next,detail[next],reason);}}>{(['adoption','application'] as const).filter(key=>canChangeAnimalState(detail.canChangeState,key)).map(key=><option key={key} value={key}>{names[key]}</option>)}</select></label>
   <label>새 상태<select aria-label="새 상태" value={value} disabled={busy||blocked||dialog||Boolean(comparison)} onChange={event=>{setValue(event.target.value);dirty(axis,event.target.value,reason);}}>{Object.entries(LABELS[axis]).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
   <label className="animal-state-editor__reason" htmlFor={reasonId}>변경 사유<textarea ref={reasonInput} id={reasonId} maxLength={1000} value={reason} disabled={busy||blocked||dialog||Boolean(comparison)} onChange={event=>{setReason(event.target.value);dirty(axis,value,event.target.value);}} onCompositionStart={()=>{composition.current=true;setComposing(true);callbacks.current.onCompositionChange?.(true);}} onCompositionEnd={()=>{composition.current=false;setComposing(false);callbacks.current.onCompositionChange?.(false);}}/></label>
   <p className="animal-state-editor__count">{Array.from(reason).length} / 500자</p>
   <button ref={confirmButton} type="submit" className="button" disabled={!versionWritable||busy||blocked||composing||conflict||completed||noChange}>상태 변경 확인</button>
   {retry&&<button type="button" className="button" disabled={!versionWritable||busy||blocked||composing} onClick={()=>void submit(true)}>상태 변경 다시 시도</button>}
   {conflict&&onRebase&&<button ref={compareButton} type="button" className="button" disabled={!versionWritable||busy||blocked||composing} onClick={()=>void compare()}>최신 상태 비교</button>}
  </form>
  {comparison&&<section aria-label="최신 상태 비교"><h4>최신 상태 비교</h4><p>원래 버전 {detail.version} · 최신 버전 {comparison.version}</p>{(['adoption','application'] as const).map(key=><p key={key}>{names[key]}: {label(key,detail[key])} → {label(key,comparison[key])}</p>)}<p>선택한 {names[axis]}: {label(axis,value)}</p><p className="animal-state-editor__text">{reason}</p>{(()=>{const next=animalStateEffects(comparison,{axis,value} as AnimalStateMutationInput);return <><p>최신 상태에 적용 후: 입양 상태 {label('adoption',next.adoption)} · 입양 신청 상태 {label('application',next.application)}</p>{next.adoption===comparison.adoption&&next.application===comparison.application&&<p>최신 상태에서 적용할 변경이 없습니다. 다시 편집해 다른 상태를 선택해 주세요.</p>}</>;})()}<button type="button" className="button" disabled={busy||blocked||composing} onClick={closeComparison}>비교 닫기</button><button type="button" className="button" disabled={busy||blocked||composing} onClick={adopt}>최신 상태 기준으로 재편집</button></section>}
  {axis==='adoption'&&value==='adopted'&&<p>입양 완료로 변경하면 입양 신청이 마감됩니다.</p>}
  {busy&&<p role="status"><span className="animal-state-editor__spinner" aria-hidden="true"/>{comparing?'최신 상태를 불러오는 중…':'상태를 저장하는 중…'}</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {dialog&&<div className="animal-state-editor__backdrop"><div role="dialog" aria-modal="true" aria-labelledby={titleId} className="animal-state-editor__dialog" onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();cancel();}if(event.key==='Tab'){if(event.shiftKey&&document.activeElement===cancelButton.current){event.preventDefault();saveButton.current?.focus();}else if(!event.shiftKey&&document.activeElement===saveButton.current){event.preventDefault();cancelButton.current?.focus();}}}}><h4 id={titleId}>상태 변경 확인</h4><p>{names[axis]}: {label(axis,detail[axis])} → {label(axis,value)}</p>{effect.application!==detail.application&&axis!=='application'&&<p>입양 신청 상태: {label('application',detail.application)} → {label('application',effect.application)}</p>}<p className="animal-state-editor__text">{reason}</p><p>이름과 사진은 유지되며 변경 사유가 이력에 기록됩니다.</p><div><button ref={cancelButton} type="button" className="button" onClick={cancel}>취소</button><button ref={saveButton} type="button" className="button" disabled={blocked||composing||busy} onClick={()=>void submit()}>상태 변경 저장</button></div></div></div>}
 </section>;
}
