'use client';
import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {CLIENT_PERMISSION_RESOURCES,clientPermissionIsPage,clientPermissionResourceType,type ClientPermissionsPage,type ClientPermissionResourceId} from '@/contracts/client-permissions';
import type {ClientPermissionPatch,ClientPermissionChangeInput} from '@/contracts/client-permission-change';
import type {ClientPermissionMutationResult,ClientPermissionMutationChange} from '@/contracts/client-permission-mutation';
import './client-permission-confirmation.css';
const OPS=['view','create','edit','delete'] as const;
const hash=(v:unknown):v is string=>typeof v==='string'&&/^sha256:[a-f0-9]{64}$/.test(v);
const uuid=(v:unknown):v is string=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const id=(v:unknown):v is number=>Number.isSafeInteger(v)&&(v as number)>0;
function exact(v:unknown,keys:readonly string[]):v is Record<string,unknown>{
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.getPrototypeOf(v)!==Object.prototype||Reflect.ownKeys(v).length!==keys.length)return false;
 return keys.every(key=>{const descriptor=Object.getOwnPropertyDescriptor(v,key);return !!descriptor&&Object.hasOwn(descriptor,'value')&&descriptor.enumerable===true;});
}
function label(v:unknown):v is string{return typeof v==='string'&&v.length<=500&&v.isWellFormed()&&Array.from(v).length<=250&&new TextEncoder().encode(v).byteLength<=1000&&!/[\u0000-\u001f\u007f]/.test(v);}
function canonical(v:unknown):string{if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(key=>JSON.stringify(key)+':'+canonical((v as Record<string,unknown>)[key])).join(',')+'}';return JSON.stringify(v);}
function boolPair(v:unknown):boolean{return exact(v,['create','delete'])&&typeof v.create==='boolean'&&typeof v.delete==='boolean';}
function operations(v:unknown,resource:ClientPermissionResourceId,catalog:boolean){if(!exact(v,OPS))throw new Error();for(const op of OPS){const na=clientPermissionIsPage(resource)&&(op==='create'||op==='delete');if(na?v[op]!=='na':catalog?v[op]!=='unset':!['allow','deny','unset'].includes(v[op] as string))throw new Error();}}
function pageValue(v:unknown):ClientPermissionsPage{
 if(!exact(v,['actor','version','canEdit','resources','clients'])||!exact(v.actor,['id','label'])||!id(v.actor.id)||!label(v.actor.label)||!hash(v.version)||v.canEdit!==false||!Array.isArray(v.resources)||v.resources.length!==CLIENT_PERMISSION_RESOURCES.length||!Array.isArray(v.clients)||v.clients.length>1000)throw new Error();
 v.resources.forEach((raw,index)=>{const resource=CLIENT_PERMISSION_RESOURCES[index]!;if(!exact(raw,['id','label','type','operations'])||raw.id!==resource||!label(raw.label)||raw.type!==clientPermissionResourceType(resource))throw new Error();operations(raw.operations,resource,true);});
 let previous=0;
 for(const raw of v.clients){if(!exact(raw,['id','label','disabled','resources','accounts'])||!id(raw.id)||raw.id<=previous||raw.id===v.actor.id||!label(raw.label)||typeof raw.disabled!=='boolean'||!boolPair(raw.accounts)||!Array.isArray(raw.resources)||raw.resources.length!==CLIENT_PERMISSION_RESOURCES.length)throw new Error();previous=raw.id;raw.resources.forEach((row,index)=>{const resource=CLIENT_PERMISSION_RESOURCES[index]!;if(!exact(row,['id','operations'])||row.id!==resource)throw new Error();operations(row.operations,resource,false);});}
 if(new TextEncoder().encode(JSON.stringify(v)).byteLength>4*1024*1024)throw new Error();return v as ClientPermissionsPage;
}
export type ClientPermissionConfirmationProps={
 page:ClientPermissionsPage;targetId:number;scopeToken:unknown;reviewed:{snapshot:ClientPermissionsPage;patch:ClientPermissionPatch};ready?:boolean;
 onConfirm?:(input:ClientPermissionChangeInput,signal:AbortSignal)=>Promise<ClientPermissionMutationResult>;
 onComplete?:(result:ClientPermissionMutationResult)=>void;onCancel?:()=>void;
};
function proof(p:ClientPermissionConfirmationProps){
 const page=pageValue(p.page);if(!exact(p.reviewed,['snapshot','patch']))throw new Error();const snapshot=pageValue(p.reviewed.snapshot);
 if(canonical(page)!==canonical(snapshot)||!id(p.targetId)||p.targetId===page.actor.id)throw new Error();
 const target=page.clients.find(c=>c.id===p.targetId),patch=p.reviewed.patch;
 if(!target||target.disabled||!exact(patch,['version','targetId','policyVersion','resources','accounts','mutationId'])||patch.version!==page.version||patch.targetId!==p.targetId||patch.policyVersion!==1||!uuid(patch.mutationId)||!exact(patch.resources,CLIENT_PERMISSION_RESOURCES)||!boolPair(patch.accounts))throw new Error();
 const changes:ClientPermissionMutationChange[]=[];
 for(const resource of CLIENT_PERMISSION_RESOURCES){const next=patch.resources[resource],before=target.resources.find(r=>r.id===resource)!.operations;if(!exact(next,OPS))throw new Error();for(const op of OPS){if(typeof next[op]!=='boolean')throw new Error();const na=clientPermissionIsPage(resource)&&(op==='create'||op==='delete');if(na){if(next[op]!==false)throw new Error();continue;}if((before[op]==='allow')!==next[op])changes.push({resource,operation:op,before:before[op] as 'allow'|'deny'|'unset',after:next[op]?'allow':'deny'});}}
 for(const op of ['create','delete'] as const)if(target.accounts[op]!==patch.accounts[op])changes.push({resource:'accounts',operation:op,before:target.accounts[op]?'allow':'deny',after:patch.accounts[op]?'allow':'deny'});
 if(!changes.length)throw new Error();
 return {page,patch,changes,fingerprint:canonical({page,patch,targetId:p.targetId})};
}
function receipt(v:unknown,checked:ReturnType<typeof proof>):ClientPermissionMutationResult{
 if(!exact(v,['actorId','targetId','version','mutationId','changes','replayed'])||v.actorId!==checked.page.actor.id||v.targetId!==checked.patch.targetId||!hash(v.version)||v.version===checked.patch.version||v.mutationId!==checked.patch.mutationId||typeof v.replayed!=='boolean'||!Array.isArray(v.changes)||v.changes.length!==checked.changes.length)throw new Error();
 const changes=v.changes.map((raw,index)=>{const expected=checked.changes[index]!;if(!exact(raw,['resource','operation','before','after'])||raw.resource!==expected.resource||raw.operation!==expected.operation||(expected.resource==='accounts'&&expected.before==='deny'?!['deny','unset'].includes(raw.before as string):raw.before!==expected.before)||raw.after!==expected.after)throw new Error();return {...expected,before:raw.before as ClientPermissionMutationChange['before']};});
 return {actorId:checked.page.actor.id,targetId:checked.patch.targetId,version:v.version,mutationId:checked.patch.mutationId,changes,replayed:v.replayed};
}
type Frame={props:ClientPermissionConfirmationProps;fingerprint:string|null};
type Flight={controller:AbortController;timer:ReturnType<typeof setTimeout>|null;finish:()=>void};
/** Readiness is caller wiring, never permission or an opened native write gate. */
export function ClientPermissionConfirmation(props:ClientPermissionConfirmationProps){
 let checked:ReturnType<typeof proof>|null=null;try{checked=proof(props);}catch{}
 const frame:Frame={props,fingerprint:checked?.fingerprint??null},latest=useRef(frame);latest.current=frame;
 const root=useRef<HTMLElement>(null),password=useRef<HTMLInputElement|null>(null),composing=useRef(false),alive=useRef(false),flight=useRef<Flight|null>(null),spent=useRef(new Set<string>());
 const [mounted,setMounted]=useState(false),[phase,setPhase]=useState<'idle'|'pending'|'succeeded'|'failed'|'discarded'|'cancelled'>('idle'),[message,setMessage]=useState<string|null>(null);
 const clear=useCallback(()=>{if(password.current)password.current.value='';},[]);
 const bind=useCallback((node:HTMLInputElement|null)=>{if(node)password.current=node;else if(password.current)password.current.value='';},[]);
 function stop(){const item=flight.current;flight.current=null;if(item){if(item.timer)clearTimeout(item.timer);item.controller.abort();item.finish();}}
 function current(expected:Frame,requireReady=true){
  const p=latest.current.props;
  if(!alive.current||!root.current?.isConnected||root.current.closest('[inert], [aria-disabled="true"]')||p.page!==expected.props.page||p.reviewed!==expected.props.reviewed||!Object.is(p.scopeToken,expected.props.scopeToken)||p.targetId!==expected.props.targetId||p.ready!==expected.props.ready||p.onConfirm!==expected.props.onConfirm||p.onComplete!==expected.props.onComplete||p.onCancel!==expected.props.onCancel||requireReady&&(p.ready!==true||typeof p.onConfirm!=='function')||!expected.fingerprint)return false;
  try{return proof(p).fingerprint===expected.fingerprint;}catch{return false;}
 }
 function discard(){clear();stop();if(alive.current){setPhase('discarded');setMessage('권한표를 새로 확인한 뒤 변경안을 다시 검토해 주세요.');}}
 useLayoutEffect(()=>{alive.current=true;setMounted(true);clear();composing.current=false;setPhase('idle');setMessage(null);return()=>{alive.current=false;clear();stop();};},[props.page,props.reviewed,props.targetId,props.scopeToken,props.ready,props.onConfirm,props.onComplete,props.onCancel,frame.fingerprint,clear]);
 const canSubmit=!!(mounted&&checked&&props.ready===true&&typeof props.onConfirm==='function'&&phase==='idle'&&!spent.current.has(checked.patch.mutationId));
 async function confirm(){
  if(composing.current||flight.current||phase!=='idle'||!canSubmit)return;if(!current(frame)){discard();return;}
  let safeProof:ReturnType<typeof proof>;try{safeProof=proof(latest.current.props);}catch{discard();return;}
  const raw=password.current?.value??'';
  if(!raw||!raw.isWellFormed()||new TextEncoder().encode(raw).byteLength>4096){clear();setMessage('비밀번호는 비어 있지 않은 4096바이트 이내의 값으로 다시 입력해 주세요.');return;}
  // The cloned proposal is password-free; credentials live only in this invocation.
  const input:ClientPermissionChangeInput={...structuredClone(safeProof.patch),reauthPassword:raw};
  if(new TextEncoder().encode(JSON.stringify(input)).byteLength>32768){clear();setMessage('입력 크기를 줄인 뒤 다시 확인해 주세요.');return;}
  if(!current(frame)){discard();return;}
  const controller=new AbortController();let finish!:()=>void;const interrupted=new Promise<null>(resolve=>{finish=()=>resolve(null);});
  const item:Flight={controller,timer:null,finish};flight.current=item;spent.current.add(safeProof.patch.mutationId);clear();setMessage(null);setPhase('pending');
  item.timer=setTimeout(()=>{if(flight.current!==item)return;stop();if(alive.current){setPhase(current(frame)?'failed':'discarded');setMessage('처리 결과를 확인하지 못했습니다. 권한표를 새로 확인한 뒤 변경안을 다시 검토해 주세요.');}},45000);
  try{
   const value=await Promise.race([Promise.resolve(props.onConfirm!(input,controller.signal)).then(result=>({result})),interrupted]);
   if(flight.current!==item||controller.signal.aborted||!current(frame)){if(flight.current===item)discard();return;}if(!value)return;
   const safe=receipt(value.result,safeProof);if(!current(frame)){discard();return;}
   stop();setPhase('succeeded');setMessage(null);try{latest.current.props.onComplete?.(safe);}catch{/* Completion cannot retry a mutation or surface private errors. */}
  }catch{if(flight.current!==item)return;const authorized=current(frame);stop();if(alive.current){setPhase(authorized?'failed':'discarded');setMessage('처리 결과를 확인하지 못했습니다. 권한표를 새로 확인한 뒤 변경안을 다시 검토해 주세요.');}}
 }
 function cancel(){if(composing.current||phase==='cancelled'||!alive.current||!root.current?.isConnected||root.current.closest('[inert], [aria-disabled="true"]'))return;if(!current(frame,false)){discard();return;}clear();stop();setPhase('cancelled');setMessage(null);try{latest.current.props.onCancel?.();}catch{}}
 if(!checked)return <section className="client-permission-confirmation" aria-label="메뉴 권한 저장 확인"><p role="alert">권한표를 새로 확인한 뒤 변경안을 다시 검토해 주세요.</p></section>;
 const target=checked.page.clients.find(c=>c.id===checked!.patch.targetId)!;
 return <section ref={root} className="client-permission-confirmation" aria-label="메뉴 권한 저장 확인" aria-busy={phase==='pending'} onCompositionStartCapture={()=>{composing.current=true;}} onCompositionEndCapture={()=>{composing.current=false;}} onKeyDownCapture={event=>{if(event.key==='Enter'&&(composing.current||event.nativeEvent.isComposing||event.keyCode===229))event.preventDefault();}}>
  <h3>메뉴 권한 변경 확인</h3><dl><dt>변경할 계정</dt><dd>{target.label||`표시 이름 없음 (계정 ${target.id})`}</dd><dt>변경 항목</dt><dd>{checked.changes.length}개</dd></dl>
  {phase==='idle'&&<p>아직 저장되지 않았습니다.</p>}
  {canSubmit&&<form aria-label="메뉴 권한 변경 저장 확인" autoComplete="off" onSubmit={event=>{event.preventDefault();void confirm();}}><label>현재 내 계정 비밀번호<input ref={bind} type="password" autoComplete="off"/></label><p>현재 로그인한 내 계정의 비밀번호로 다시 확인합니다.</p><button type="submit">메뉴 권한 변경 저장</button></form>}
  {phase==='pending'&&<p role="status"><span className="client-permission-confirmation__spinner" aria-hidden="true"/>메뉴 권한 변경을 처리하고 있습니다.</p>}
  {phase==='succeeded'&&<p role="status">메뉴 권한 변경이 확인되었습니다.</p>}
  {message&&<p role="alert">{message}</p>}
  {!canSubmit&&phase==='idle'&&<p>저장 준비가 끝나면 비밀번호를 다시 확인합니다.</p>}
  {phase!=='succeeded'&&phase!=='cancelled'&&<button type="button" onClick={cancel}>취소</button>}
 </section>;
}
