'use client';
import {useCallback,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {CLIENT_PERMISSION_RESOURCES,clientPermissionIsPage,type ClientPermissionsPage} from '@/contracts/client-permissions';
import {clientPermissionsValue,CLIENT_PERMISSIONS_MAX_BYTES} from '@/contracts/client-permission-values';
import type {ClientPermissionPatch,ClientPermissionChangeInput} from '@/contracts/client-permission-change';
import type {ClientPermissionMutationResult,ClientPermissionMutationChange} from '@/contracts/client-permission-mutation';
import {ClientPermissionEditor} from './ClientPermissionEditor';
import type {ClientPermissionReviewProof} from './ClientPermissionChangeReview';
import {ClientPermissionConfirmation} from './ClientPermissionConfirmation';

export type ClientPermissionWorkflowProps={page:ClientPermissionsPage;targetId:number;scopeToken:unknown;authorityEpoch:number;ready?:boolean;onDirtyChange?:(dirty:boolean)=>void;onBusyChange?:(busy:boolean)=>void;
 onConfirm?:(input:ClientPermissionChangeInput,signal:AbortSignal)=>Promise<ClientPermissionMutationResult>;onComplete?:(result:ClientPermissionMutationResult)=>void};
type Reviewed={snapshot:ClientPermissionsPage;patch:ClientPermissionPatch};
const OPS=['view','create','edit','delete'] as const;
function exact(value:unknown,keys:readonly string[]):value is Record<string,unknown>{
 if(!value || typeof value!=='object' || Array.isArray(value) || Object.getPrototypeOf(value)!==Object.prototype || Reflect.ownKeys(value).length!==keys.length)return false;
 return keys.every(key=>{const descriptor=Object.getOwnPropertyDescriptor(value,key);return !!descriptor && descriptor.enumerable && Object.hasOwn(descriptor,'value');});
}
function stamp(page:ClientPermissionsPage):string|null{try{
 const safe=clientPermissionsValue(page,page.actor.id),raw=JSON.stringify(page);
 if(new TextEncoder().encode(raw).byteLength>CLIENT_PERMISSIONS_MAX_BYTES)return null;return JSON.stringify(safe);
 }catch{return null;}}
function freeze<T>(value:T):T{if(value && typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;}
function changes(reviewed:Reviewed):ClientPermissionMutationChange[]{
 const patch=reviewed.patch,target=reviewed.snapshot.clients.find(client=>client.id===patch.targetId);
 if(!target || target.disabled || !exact(patch,['version','targetId','policyVersion','resources','accounts','mutationId'])
  || patch.version!==reviewed.snapshot.version || patch.targetId===reviewed.snapshot.actor.id || patch.policyVersion!==1
  || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(patch.mutationId)
  || !exact(patch.resources,CLIENT_PERMISSION_RESOURCES) || !exact(patch.accounts,['create','delete']))throw new Error();
 const result:ClientPermissionMutationChange[]=[];
 for(const resource of CLIENT_PERMISSION_RESOURCES){
  const next=patch.resources[resource],before=target.resources.find(row=>row.id===resource)!.operations;
  if(!exact(next,OPS))throw new Error();
  for(const operation of OPS){if(typeof next[operation]!=='boolean')throw new Error();const na=clientPermissionIsPage(resource)&&(operation==='create'||operation==='delete');
   if(na){if(next[operation]!==false)throw new Error();continue;}
   if((before[operation]==='allow')!==next[operation])result.push({resource,operation,before:before[operation] as 'allow'|'deny'|'unset',after:next[operation]?'allow':'deny'});
  }
 }
 for(const operation of ['create','delete'] as const){if(typeof patch.accounts[operation]!=='boolean')throw new Error();if(target.accounts[operation]!==patch.accounts[operation])result.push({resource:'accounts',operation,before:target.accounts[operation]?'allow':'deny',after:patch.accounts[operation]?'allow':'deny'});}
 if(!result.length || result.length>50)throw new Error();return result;
}
function receipt(value:unknown,reviewed:Reviewed):ClientPermissionMutationResult{if(!exact(value,['actorId','targetId','version','mutationId','changes','replayed']) || value.actorId!==reviewed.snapshot.actor.id
 || value.targetId!==reviewed.patch.targetId || value.mutationId!==reviewed.patch.mutationId || typeof value.version!=='string' || !/^sha256:[a-f0-9]{64}$/.test(value.version)
 || value.version===reviewed.patch.version || typeof value.replayed!=='boolean' || !Array.isArray(value.changes))throw new Error();
 const expected=changes(reviewed);if(value.changes.length!==expected.length)throw new Error();
 const actual=value.changes.map((raw,index)=>{const wanted=expected[index]!;if(!exact(raw,['resource','operation','before','after']) || raw.resource!==wanted.resource || raw.operation!==wanted.operation || raw.after!==wanted.after
  || (wanted.resource==='accounts'&&wanted.before==='deny'?!['deny','unset'].includes(raw.before as string):raw.before!==wanted.before))throw new Error();return {...wanted,before:raw.before as ClientPermissionMutationChange['before']};});
 return {actorId:reviewed.snapshot.actor.id,targetId:reviewed.patch.targetId,version:value.version,mutationId:reviewed.patch.mutationId,changes:actual,replayed:value.replayed};
}
function sameFrame(a:ClientPermissionWorkflowProps,b:ClientPermissionWorkflowProps){return a.page===b.page && a.targetId===b.targetId && Object.is(a.scopeToken,b.scopeToken) && a.authorityEpoch===b.authorityEpoch
 && a.ready===b.ready && a.onConfirm===b.onConfirm && a.onComplete===b.onComplete;}
/** A local review receipt becomes a credential frame only through explicit user confirmation. */
export function ClientPermissionWorkflow(props:ClientPermissionWorkflowProps){
 const pageStamp=stamp(props.page),live=useRef(props);live.current=props;
 const [boundary,setBoundary]=useState({props,stamp:pageStamp,epoch:0,stale:false});
 if(!sameFrame(boundary.props,props) || boundary.stamp!==pageStamp){
  const stale=boundary.props.page===props.page && boundary.props.targetId===props.targetId
   && (!Object.is(boundary.props.scopeToken,props.scopeToken) || boundary.props.authorityEpoch!==props.authorityEpoch || boundary.stale);
  setBoundary({props,stamp:pageStamp,epoch:boundary.epoch+1,stale});return null;
 }
 return <WorkflowSession key={boundary.epoch} {...props} pageStamp={pageStamp} stale={boundary.stale} live={live}/>;
}
function WorkflowSession(props:ClientPermissionWorkflowProps&{pageStamp:string|null;stale:boolean;live:{current:ClientPermissionWorkflowProps}}){
 const {page,targetId,scopeToken,authorityEpoch}=props,root=useRef<HTMLElement>(null),mounted=useRef(false),composing=useRef(false),flight=useRef<{signal:AbortSignal}|null>(null),completed=useRef(false);
 const [reviewed,setReviewed]=useState<Reviewed|null>(null),reviewNow=useRef(reviewed);reviewNow.current=reviewed;
 const [returned,setReturned]=useState(false),accepted=useRef<{reviewed:Reviewed;result:ClientPermissionMutationResult}|null>(null);
 const context=useMemo(()=>props,[page,targetId,scopeToken,authorityEpoch,props.ready,props.onConfirm,props.onComplete,props.pageStamp,props.stale,props.live]);
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;flight.current=null;props.onBusyChange?.(false);};},[]);
 const active=useCallback(()=>{
  const now=context.live.current;
  if(!mounted.current || !sameFrame(context,now) || context.stale || !context.pageStamp || stamp(now.page)!==context.pageStamp)return false;
  const target=now.page.clients.find(client=>client.id===now.targetId);
  return Number.isSafeInteger(authorityEpoch) && authorityEpoch>=0 && !!target && !target.disabled && target.id!==now.page.actor.id
   && now.ready===true && typeof now.onConfirm==='function' && !composing.current && !!root.current?.isConnected && !root.current.closest('[inert],[aria-disabled="true"]');
 },[context,authorityEpoch]);
 const receiveReview=useCallback((patch:ClientPermissionPatch,proof:ClientPermissionReviewProof)=>{
  if(!active() || reviewNow.current || flight.current || !exact(proof,['actorId','version','targetId','authorityEpoch'])
   || proof.actorId!==page.actor.id || proof.version!==page.version || proof.targetId!==targetId || proof.authorityEpoch!==authorityEpoch)return;
  const next=freeze({snapshot:structuredClone(page),patch:structuredClone(patch)});try{changes(next);}catch{return;}
  if(!active())return;completed.current=false;reviewNow.current=next;setReviewed(next);setReturned(false);
 },[active,page,targetId,authorityEpoch]);
 const send=useCallback(async(input:ClientPermissionChangeInput,signal:AbortSignal)=>{
  const current=reviewNow.current;if(!current || current!==reviewed || !active() || flight.current || completed.current || signal.aborted
   || !exact(input,['version','targetId','policyVersion','resources','accounts','mutationId','reauthPassword'])
   || typeof input.reauthPassword!=='string' || !input.reauthPassword || !input.reauthPassword.isWellFormed() || new TextEncoder().encode(input.reauthPassword).byteLength>4096)throw new Error('Confirmation unavailable');
  const {reauthPassword:unused,...patch}=input;void unused;if(JSON.stringify(patch)!==JSON.stringify(current.patch))throw new Error('Confirmation unavailable');
  const ticket={signal};flight.current=ticket;accepted.current=null;props.live.current.onBusyChange?.(true);const release=()=>{if(flight.current===ticket)props.live.current.onBusyChange?.(false);};signal.addEventListener('abort',release,{once:true});
  try{
   const response=await props.onConfirm!(input,signal);
   if(!active() || signal.aborted || flight.current!==ticket || reviewNow.current!==current)throw new Error('Confirmation unavailable');
   try{const safe=receipt(response,current);accepted.current={reviewed:current,result:freeze(structuredClone(safe))};return safe;}catch{throw new Error('Confirmation unavailable');}
  }finally{signal.removeEventListener('abort',release);if(flight.current===ticket){release();flight.current=null;}}
 },[active,props.onConfirm,reviewed]);
 const finish=useCallback((result:ClientPermissionMutationResult)=>{
  const current=reviewNow.current;if(!current || current!==reviewed || !active() || flight.current || completed.current || accepted.current?.reviewed!==current)return;
  let safe:ClientPermissionMutationResult;try{safe=receipt(result,current);}catch{return;}
  if(!active() || JSON.stringify(safe)!==JSON.stringify(accepted.current.result))return;completed.current=true;props.onComplete?.(safe);
 },[active,props.onComplete,reviewed]);
 const cancel=useCallback(()=>{
  // The primitive aborts its owned signal before cancel; stopping local UI is not server rollback.
  if(!reviewed || reviewNow.current!==reviewed || !active() || (flight.current && !flight.current.signal.aborted) || completed.current)return;
  props.live.current.onBusyChange?.(false);flight.current=null;accepted.current=null;reviewNow.current=null;setReviewed(null);setReturned(true);
 },[active,reviewed]);
 // These callbacks remain stable during credential input; the primitive wipes on callback changes.
 const callbacks=useMemo(()=>({send,finish,cancel}),[send,finish,cancel]);
 return <section ref={root} aria-label="권한 변경 절차" onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}}>
  {props.stale?<p role="alert">최신 권한 정보를 다시 확인해 주세요.</p>:<>
   {returned && <p role="status">재확인을 취소했습니다. 편집으로 돌아가 변경안을 다시 검토할 수 있습니다.</p>}
   <div data-permission-workflow-editor hidden={!!reviewed} inert={reviewed?true:undefined}>
    <ClientPermissionEditor currentPage={page} targetId={targetId} scopeToken={scopeToken} authorityEpoch={authorityEpoch}
     onDirtyChange={props.onDirtyChange} enabled={props.ready===true && typeof props.onConfirm==='function'} confirmationReady={props.ready===true && typeof props.onConfirm==='function'} onConfirm={receiveReview}/>
   </div>
   {reviewed && <ClientPermissionConfirmation page={page} targetId={targetId} scopeToken={scopeToken} reviewed={reviewed} ready={props.ready===true}
    onConfirm={callbacks.send} onComplete={callbacks.finish} onCancel={callbacks.cancel}/>}
  </>}
 </section>;
}
