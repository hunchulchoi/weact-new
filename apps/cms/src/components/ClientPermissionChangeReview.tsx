'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import {clientPermissionResourceType,clientPermissionIsPage,CLIENT_PERMISSION_RESOURCES,type ClientPermissionOperations,type ClientPermissionsPage} from '@/contracts/client-permissions';
import type {ClientPermissionPatch} from '@/contracts/client-permission-change';
import './client-permission-change-review.css';

export type ClientPermissionReviewProof={actorId:number;version:string;targetId:number;authorityEpoch:number};
export type ClientPermissionChangeReviewProps={currentPage:ClientPermissionsPage;targetId:number;proposal:ClientPermissionPatch;authorityEpoch:number;enabled?:boolean;onConfirm:(patch:ClientPermissionPatch,proof:ClientPermissionReviewProof)=>void|Promise<void>;onCancel?:()=>void};
const IDS=CLIENT_PERMISSION_RESOURCES,OPS=['view','create','edit','delete'] as const;
const OP_LABEL={view:'조회',create:'추가',edit:'수정',delete:'삭제'};
const LABELS={allow:'허용',deny:'명시 거부',unset:'미설정 · 거부',na:'해당 없음'};
const INVALID='변경 제안을 확인할 수 없습니다. 최신 권한 정보를 다시 확인해 주세요.';
function record(value:unknown,keys:readonly string[]):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)throw new Error();const r=value as Record<string,unknown>;if(Object.keys(r).length!==keys.length||Object.keys(r).some(k=>!keys.includes(k)))throw new Error();return r;}
function positive(value:unknown){if(!Number.isSafeInteger(value)||(value as number)<1)throw new Error();return value as number;}
function plain(value:unknown){if(typeof value!=='string'||!value.isWellFormed()||[...value].length>250||new TextEncoder().encode(value).length>1000||/[\u0000-\u001f\u007f]/.test(value))throw new Error();return value;}
const pageResource=clientPermissionIsPage;
function stored(value:unknown,id:string,catalog=false):ClientPermissionOperations{const r=record(value,OPS);for(const op of OPS){const na=pageResource(id)&&(op==='create'||op==='delete');if(na?r[op]!=='na':catalog?r[op]!=='unset':!['allow','deny','unset'].includes(r[op] as string))throw new Error();}return {...r} as ClientPermissionOperations;}
function bools(value:unknown,keys:readonly string[]){const r=record(value,keys);for(const key of keys)if(typeof r[key]!=='boolean')throw new Error();return r as Record<string,boolean>;}
type Change={id:string;label:string;before:string;after:string};
function review(props:ClientPermissionChangeReviewProps){try{
 const source=record(props.currentPage,['actor','version','canEdit','resources','clients']),actor=record(source.actor,['id','label']),actorId=positive(actor.id);plain(actor.label);
 if(source.canEdit!==false||typeof source.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(source.version)||!Array.isArray(source.resources)||source.resources.length!==IDS.length||!Array.isArray(source.clients)||source.clients.length>1000||!Number.isSafeInteger(props.authorityEpoch)||props.authorityEpoch<0||typeof props.enabled!=='undefined'&&typeof props.enabled!=='boolean')throw new Error();
 const resources=source.resources.map((value,index)=>{const r=record(value,['id','label','type','operations']),id=IDS[index]!;if(r.id!==id||r.type!==(clientPermissionResourceType(id)))throw new Error();stored(r.operations,id,true);return {id,label:plain(r.label)};});
 let priorId=0;const clients=source.clients.map(value=>{const r=record(value,['id','label','disabled','resources','accounts']),id=positive(r.id);if(id<=priorId||typeof r.disabled!=='boolean'||!Array.isArray(r.resources)||r.resources.length!==IDS.length)throw new Error();priorId=id;
  const policy=r.resources.map((value,index)=>{const item=record(value,['id','operations']),resource=IDS[index]!;if(item.id!==resource)throw new Error();return {id:resource,operations:stored(item.operations,resource)};});
  const accounts=bools(r.accounts,['create','delete']);return {id,label:plain(r.label),disabled:r.disabled,resources:policy,accounts};
 });
 const targetId=positive(props.targetId),target=clients.find(client=>client.id===targetId);if(!target||targetId===actorId)throw new Error();
 const raw=record(props.proposal,['version','targetId','policyVersion','resources','accounts','mutationId']);
 if(raw.version!==source.version||raw.targetId!==targetId||raw.policyVersion!==1||typeof raw.mutationId!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(raw.mutationId))throw new Error();
 const proposed=record(raw.resources,IDS),changes:Change[]=[],copy:ClientPermissionPatch['resources']={} as ClientPermissionPatch['resources'];
 for(const resource of resources){const next=bools(proposed[resource.id],OPS),before=target.resources.find(row=>row.id===resource.id)!;copy[resource.id]={view:next.view!,create:next.create!,edit:next.edit!,delete:next.delete!};
  for(const op of OPS){const old=before.operations[op],na=pageResource(resource.id)&&(op==='create'||op==='delete');if(na&&next[op])throw new Error();
   if(!na&&(old==='allow')!==next[op])changes.push({id:`${resource.id}.${op}`,label:`${resource.label} · ${OP_LABEL[op]}`,before:LABELS[old],after:next[op]?'허용':'명시 거부'});
  }
 }
 const accounts=bools(raw.accounts,['create','delete']);for(const op of ['create','delete'] as const)if(accounts[op]!==target.accounts[op])changes.push({id:`accounts.${op}`,label:`클라이언트 계정 · ${op==='create'?'추가':'삭제'} 위임`,before:target.accounts[op]?'허용':'명시 거부',after:accounts[op]?'허용':'명시 거부'});
 const patch:ClientPermissionPatch={version:raw.version as string,targetId,policyVersion:1,resources:copy,accounts:{create:accounts.create!,delete:accounts.delete!},mutationId:raw.mutationId};
 const proof={actorId,version:patch.version,targetId,authorityEpoch:props.authorityEpoch};
 return {patch,proof,changes,targetDisabled:target.disabled,label:target.label.trim()?target.label:`이름 미설정 · 계정 ${targetId}`,fingerprint:JSON.stringify({proof,patch,target,resources})};
 }catch{return null;}}

/** A password-free review callback. The callback itself is not a native write grant. */
export function ClientPermissionChangeReview(props:ClientPermissionChangeReviewProps){
 const checked=review(props),latest=useRef(props);latest.current=props;
 const root=useRef<HTMLElement|null>(null),mounted=useRef(false),composing=useRef(false),sending=useRef(false),terminal=useRef(false),generation=useRef(0);
 const [pending,setPending]=useState(false),[confirmed,setConfirmed]=useState(false),[canceled,setCanceled]=useState(false),[error,setError]=useState<string|null>(null),[composition,setComposition]=useState(false);
 useLayoutEffect(()=>{mounted.current=true;generation.current++;sending.current=false;terminal.current=false;composing.current=false;setComposition(false);setPending(false);setConfirmed(false);setCanceled(false);setError(null);return()=>{mounted.current=false;generation.current++;sending.current=false;};},[props.currentPage,props.proposal,props.targetId,props.authorityEpoch,props.enabled]);
 const contextCurrent=()=>{
  const now=latest.current;if(!checked||checked.targetDisabled||!mounted.current||now.currentPage!==props.currentPage||now.proposal!==props.proposal||now.targetId!==props.targetId||now.authorityEpoch!==props.authorityEpoch||now.enabled!==true||composing.current||!root.current?.isConnected||root.current.closest('[inert],[aria-disabled="true"]'))return false;
  return review(now)?.fingerprint===checked.fingerprint;
 };
 async function confirm(){
  if(!contextCurrent()||!checked?.changes.length||sending.current||terminal.current)return;
  const epoch=generation.current;sending.current=true;setPending(true);setError(null);
  try{await latest.current.onConfirm(checked.patch,{...checked.proof});if(generation.current===epoch&&contextCurrent()){terminal.current=true;setConfirmed(true);}}
  catch{if(generation.current===epoch&&contextCurrent())setError('변경 확인을 완료하지 못했습니다. 다시 확인해 주세요.');}
  finally{if(generation.current===epoch&&mounted.current){sending.current=false;setPending(false);}}
 }
 const disabled=!checked?.changes.length||checked?.targetDisabled||props.enabled!==true||pending||confirmed||canceled||composition;
 return <section ref={root} className="client-permission-change-review" aria-label="권한 변경 확인" aria-busy={pending} onCompositionStart={()=>{composing.current=true;setComposition(true);}} onCompositionEnd={()=>{composing.current=false;setComposition(false);}}>
  <h2>{checked?`${checked.label} 권한 변경 확인`:'권한 변경 확인'}</h2>
  {!checked?<p role="alert">{INVALID}</p>:<>
   {checked.targetDisabled&&<p role="status">비활성 계정의 권한 변경은 확인할 수 없습니다.</p>}
   <p>변경 전후를 확인해 주세요. 확인 후에도 저장을 위한 개발자 재인증과 서버 권한 검사가 필요합니다.</p>
   {checked.changes.length===0?<p>변경된 권한이 없습니다.</p>:<div className="client-permission-change-review__scroll" role="region" aria-label="권한 변경 전후 표" tabIndex={0}><table aria-label="권한 변경 전후"><thead><tr><th scope="col">메뉴 · 작업</th><th scope="col">변경 전</th><th scope="col">변경 후</th></tr></thead><tbody>{checked.changes.map(change=><tr key={change.id} data-change-id={change.id}><th scope="row">{change.label}</th><td>{change.before}</td><td>{change.after}</td></tr>)}</tbody></table></div>}
   <p className="client-permission-change-review__help">변경되지 않은 미설정 권한은 그대로 유지됩니다. 계정 추가·삭제 위임은 콘텐츠 메뉴 권한과 별개입니다.</p>
  </>}
  {error&&<p role="alert">{error}</p>}
  {pending&&<p role="status"><span className="client-permission-change-review__spinner" aria-hidden="true"/>변경 내용을 확인하는 중…</p>}
  {confirmed&&<p role="status">변경 내용을 확인했습니다.</p>}
  {canceled&&<p role="status">변경 검토를 취소했습니다.</p>}
  <div className="client-permission-change-review__actions"><button type="button" disabled={disabled} onClick={()=>void confirm()}>변경 내용 확인</button>{props.onCancel&&<button type="button" disabled={props.enabled!==true||pending||confirmed||canceled||composition||!checked||checked.targetDisabled} onClick={()=>{if(!contextCurrent()||sending.current||terminal.current)return;terminal.current=true;try{latest.current.onCancel?.();setCanceled(true);}catch{terminal.current=false;setError('변경 확인을 완료하지 못했습니다. 다시 확인해 주세요.');}}}>변경 검토 취소</button>}</div>
 </section>;
}
