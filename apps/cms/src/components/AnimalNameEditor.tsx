'use client';
import {useLayoutEffect,useId,useRef,useState} from 'react';
import {ANIMAL_NOTE_KEYS,ANIMAL_PUBLIC_TABS,ANIMAL_STATES} from '@/contracts/domain-animals';
import type {DomainAnimalDetail} from '@/contracts/domain-animals';
import {animalStateAuthority} from '@/lib/animal-state-result';
import {normalizeAnimalName} from '@/contracts/domain-animal-mutation';

type Props={detail:DomainAnimalDetail;onSaved:(detail:DomainAnimalDetail)=>void;onAuthorityDenied:(status:401|403)=>void;onBusyChange?:(busy:boolean)=>void;onDirtyChange?:(dirty:boolean)=>void;onCompositionChange?:(composing:boolean)=>void;blocked?:boolean};
type Attempt={version:number;name:string;mutationId:string};
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const INPUT_ERROR='이름은 제어 문자 없이 1~120자로 입력해 주세요.';
const RETRY_ERROR='이름을 저장하지 못했습니다. 입력한 내용을 유지했습니다. 다시 시도해 주세요.';
class NameFailure extends Error {constructor(readonly status:number){super('Animal name request failed');}}

/** Validate the current owner proof without copying any unknown source fields. */
function savedDetail(value:unknown,owner:DomainAnimalDetail,attempt:Attempt):DomainAnimalDetail {
 if(!value||typeof value!=='object'||Array.isArray(value))throw new NameFailure(503);
 const v=value as Record<string,unknown>;
 if(v.id!==owner.id||typeof v.id!=='string'||!UUID.test(v.id)||v.version!==attempt.version+1||v.name!==attempt.name||v.canEdit!==true||typeof v.species!=='string'||!/^[a-z][a-z0-9_-]{0,31}$/.test(v.species)||typeof v.updatedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{6})?Z$/.test(v.updatedAt))throw new NameFailure(503);
 for(const key of ['species','sex','protection','adoption','application','publication','isPublic','publicTab'] as const)if(v[key]!==owner[key])throw new NameFailure(503);
 const date=new Date(v.updatedAt.slice(0,19)+'.000Z');
 if(!Number.isFinite(date.valueOf())||date.toISOString()!==v.updatedAt.slice(0,19)+'.000Z')throw new NameFailure(503);
 for(const axis of ['protection','adoption','application','publication'] as const)if(!(ANIMAL_STATES[axis] as readonly unknown[]).includes(v[axis]))throw new NameFailure(503);
 const isPublic=v.publication==='published'&&v.protection==='in_care';
 if(v.isPublic!==isPublic||(!isPublic?v.publicTab!==null:!(ANIMAL_PUBLIC_TABS as readonly unknown[]).includes(v.publicTab))||!['male','female','unknown'].includes(v.sex as string)||!v.notes||typeof v.notes!=='object'||Array.isArray(v.notes))throw new NameFailure(503);
 const sourceNotes=v.notes as Record<string,unknown>;
 const notes:DomainAnimalDetail['notes']={} as DomainAnimalDetail['notes'];
 for(const key of ANIMAL_NOTE_KEYS){const text=sourceNotes[key];if(text!==owner.notes[key]||text!==null&&(typeof text!=='string'||!text.isWellFormed()||new TextEncoder().encode(text).length>65535||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)))throw new NameFailure(503);notes[key]=text as string|null;}
 const stateAuthority=Object.hasOwn(v,'canChangeState')?animalStateAuthority(v.canChangeState):undefined;
 return {...(stateAuthority?{canChangeState:stateAuthority}:{}),id:v.id,version:v.version as number,name:attempt.name,species:v.species,updatedAt:v.updatedAt,canEdit:true,protection:v.protection as DomainAnimalDetail['protection'],adoption:v.adoption as DomainAnimalDetail['adoption'],application:v.application as DomainAnimalDetail['application'],publication:v.publication as DomainAnimalDetail['publication'],isPublic,publicTab:v.publicTab as DomainAnimalDetail['publicTab'],sex:v.sex as DomainAnimalDetail['sex'],notes};
}
async function saveName(owner:DomainAnimalDetail,attempt:Attempt,controller:AbortController):Promise<DomainAnimalDetail>{
 const signal=controller.signal;
 let rejectAbort!:(error:NameFailure)=>void;
 const aborted=new Promise<never>((_resolve,reject)=>{rejectAbort=reject;});
 const onAbort=()=>rejectAbort(new NameFailure(503));
 signal.addEventListener('abort',onAbort,{once:true});
 const timer=setTimeout(()=>controller.abort(),15000);
 const work=(async()=>{
  if(signal.aborted)throw new NameFailure(503);
  const response=await fetch('/api/cms/animals/'+owner.id+'/name',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify(attempt)});
  if(response.status!==200)throw new NameFailure(response.status);
  if(response.headers.get('content-type')?.split(';')[0]?.trim()!=='application/json'||!response.body)throw new NameFailure(503);
  const reader=response.body.getReader();let size=0;const chunks:Uint8Array[]=[];
  try{for(;;){if(signal.aborted)throw new NameFailure(503);const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2*1024*1024)throw new NameFailure(503);chunks.push(value);}}
  finally{void reader.cancel().catch(()=>{});reader.releaseLock();}
  if(signal.aborted)throw new NameFailure(503);
  const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  return savedDetail(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)),owner,attempt);
 })();
 try{return await Promise.race([work,aborted]);}finally{clearTimeout(timer);signal.removeEventListener('abort',onAbort);}
}

export function AnimalNameEditor({detail,onSaved,onAuthorityDenied,onBusyChange,onDirtyChange,onCompositionChange,blocked=false}:Props){
 const callbacks=useRef({onSaved,onAuthorityDenied,onBusyChange,onDirtyChange,onCompositionChange});callbacks.current={onSaved,onAuthorityDenied,onBusyChange,onDirtyChange,onCompositionChange};
 const inputId=useId(),errorId=useId();
 const [name,setName]=useState(detail.name),[busy,setBusy]=useState(false),[composing,setComposing]=useState(false),[error,setError]=useState<string|null>(null),[notice,setNotice]=useState<string|null>(null),[conflict,setConflict]=useState(false),[denied,setDenied]=useState(false),[retry,setRetry]=useState(false);
 const identity=detail.id+':'+detail.version+':'+detail.canEdit+':'+detail.name;
 const current=useRef(identity),generation=useRef(0),pending=useRef(false),composition=useRef(false),attempt=useRef<Attempt|null>(null),controller=useRef<AbortController|null>(null),successful=useRef<string|null>(null);
 current.current=identity;
 useLayoutEffect(()=>{
  generation.current++;controller.current?.abort();controller.current=null;pending.current=false;composition.current=false;attempt.current=null;
  callbacks.current.onBusyChange?.(false);callbacks.current.onDirtyChange?.(false);callbacks.current.onCompositionChange?.(false);
  setName(detail.name);setBusy(false);setComposing(false);setError(null);setConflict(false);setDenied(false);setRetry(false);
  if(successful.current!==identity)setNotice(null);
  return()=>{generation.current++;controller.current?.abort();pending.current=false;callbacks.current.onBusyChange?.(false);callbacks.current.onDirtyChange?.(false);callbacks.current.onCompositionChange?.(false);};
 },[identity,detail.name]);
 async function submit(){
  if(blocked||detail.canEdit!==true||pending.current||composition.current||conflict||denied||!UUID.test(detail.id)||!Number.isSafeInteger(detail.version)||detail.version<1||detail.version>=Number.MAX_SAFE_INTEGER)return;
  let canonical:string;try{canonical=normalizeAnimalName(name);}catch{setError(INPUT_ERROR);setNotice(null);return;}
  if(!attempt.current||attempt.current.version!==detail.version||attempt.current.name!==canonical)attempt.current={version:detail.version,name:canonical,mutationId:crypto.randomUUID()};
  const payload=attempt.current,epoch=++generation.current,expectedIdentity=identity,requestController=new AbortController();controller.current=requestController;pending.current=true;callbacks.current.onBusyChange?.(true);setBusy(true);setError(null);setNotice(null);
  const active=()=>generation.current===epoch&&current.current===expectedIdentity;
  try{
   const saved=await saveName(detail,payload,requestController);
   if(!active()||requestController.signal.aborted)return;
   successful.current=saved.id+':'+saved.version+':'+saved.canEdit+':'+saved.name;
   setName(saved.name);setNotice('이름을 저장했습니다.');setRetry(false);attempt.current=null;callbacks.current.onDirtyChange?.(false);callbacks.current.onSaved(saved);
  }catch(error){
   if(!active())return;
   const status=error instanceof NameFailure?error.status:503;
   if(status===401||status===403){setDenied(true);setError(status===401?'로그인이 필요합니다.':'개체 자료를 수정할 권한이 없습니다.');callbacks.current.onAuthorityDenied(status);}
   else if(status===409){setConflict(true);setRetry(false);setError('기록이 변경되었습니다. 입력한 이름을 확인한 뒤 상세를 다시 불러와 주세요.');}
   else {setRetry(status!==400&&status!==422);setError(status===400||status===422?INPUT_ERROR:RETRY_ERROR);}
  }finally{if(active()){pending.current=false;controller.current=null;callbacks.current.onBusyChange?.(false);setBusy(false);}}
 }
 if(detail.canEdit!==true)return null;
 if(denied)return <p role="alert">{error}</p>;
 return <section className="animal-workspace__name-editor" aria-label="개체 이름 수정">
  <h3>이름 수정</h3><p className="animal-workspace__help">이름만 변경합니다. 보호·입양·공개 상태와 사진은 유지됩니다.</p>
  <form aria-label="개체 이름 수정" onSubmit={event=>{event.preventDefault();void submit();}} aria-busy={busy}>
   <label htmlFor={inputId}>개체 이름</label>
   <input id={inputId} type="text" maxLength={240} value={name} disabled={busy||blocked} aria-invalid={Boolean(error)} aria-describedby={error?errorId:undefined}
    onChange={event=>{attempt.current=null;callbacks.current.onDirtyChange?.(event.target.value!==detail.name);setName(event.target.value);if(!conflict)setError(null);setNotice(null);setRetry(false);}}
    onCompositionStart={()=>{composition.current=true;callbacks.current.onCompositionChange?.(true);setComposing(true);}}
    onCompositionEnd={()=>{composition.current=false;callbacks.current.onCompositionChange?.(false);setComposing(false);}}
    onPaste={event=>{if(/[\u0000-\u001f\u007f]/.test(event.clipboardData.getData('text/plain'))){event.preventDefault();setError(INPUT_ERROR);setNotice(null);}}}/>
   <button type="submit" className="button" disabled={busy||blocked||composing||conflict}>{retry?'이름 저장 다시 시도':'이름 저장'}</button>
  </form>
  <p className="animal-workspace__help" aria-label="이름 글자 수">{Array.from(name.replace(/^ +| +$/g,'')).length} / 120자</p>
  {busy&&<p role="status" aria-label="개체 이름 저장 상태"><span className="animal-workspace__name-spinner" aria-hidden="true"/>이름을 저장하는 중…</p>}
  {error&&<p role="alert" id={errorId}>{error}</p>}
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
