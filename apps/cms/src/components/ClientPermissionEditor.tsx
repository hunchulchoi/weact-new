'use client';
import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {CLIENT_PERMISSION_RESOURCES as IDS,type ClientPermissionsPage} from '@/contracts/client-permissions';
import type {ClientPermissionPatch} from '@/contracts/client-permission-change';
import {ClientPermissionDraft} from './ClientPermissionDraft';
import {ClientPermissionChangeReview,type ClientPermissionReviewProof} from './ClientPermissionChangeReview';
import './client-permission-editor.css';

export type ClientPermissionEditorProps={currentPage:ClientPermissionsPage;targetId:number;scopeToken:unknown;authorityEpoch:number;enabled?:boolean;confirmationReady?:boolean;onDirtyChange?:(dirty:boolean)=>void;onBusyChange?:(busy:boolean)=>void;onConfirm?:(patch:ClientPermissionPatch,proof:ClientPermissionReviewProof)=>void|Promise<void>};
function sourceStamp(page:ClientPermissionsPage):string|null{try{
 if(!page||Object.keys(page).length!==5||Object.keys(page).some(key=>!['actor','version','canEdit','resources','clients'].includes(key))||!page.actor||!Number.isSafeInteger(page.actor.id)||page.actor.id<1||!/^sha256:[a-f0-9]{64}$/.test(page.version)||page.canEdit!==false||!Array.isArray(page.resources)||page.resources.length!==IDS.length||!Array.isArray(page.clients)||page.clients.length>1000||page.clients.some(client=>client.id===page.actor.id))return null;
 return JSON.stringify(page);
 }catch{return null;}}
export function ClientPermissionEditor(props:ClientPermissionEditorProps){
 const {currentPage,targetId,scopeToken,authorityEpoch,enabled=false,onConfirm}=props,stamp=sourceStamp(currentPage),hasConfirm=typeof onConfirm==='function';
 const owner=useMemo(()=>({currentPage,targetId,scopeToken,authorityEpoch,enabled,stamp,hasConfirm}),[currentPage,targetId,scopeToken,authorityEpoch,enabled,stamp,hasConfirm]);
 const ownerNow=useRef(owner);ownerNow.current=owner;
 const live=useRef(props);live.current=props;
 const previousScope=useRef({scopeToken,currentPage,stale:false});
 const stale=!Object.is(previousScope.current.scopeToken,scopeToken)?previousScope.current.currentPage===currentPage:previousScope.current.stale&&previousScope.current.currentPage===currentPage;
 useLayoutEffect(()=>{previousScope.current={scopeToken,currentPage,stale};},[scopeToken,currentPage,stale]);
 const sequence=useRef({owner,serial:0});if(sequence.current.owner!==owner)sequence.current={owner,serial:sequence.current.serial+1};
 const root=useRef<HTMLElement|null>(null),mounted=useRef(false),composing=useRef(false),sending=useRef<object|null>(null);
 const [composition,setComposition]=useState(false),[pendingOwner,setPendingOwner]=useState<typeof owner|null>(null),[reset,setReset]=useState(0);
 const [proposal,setProposal]=useState<{owner:typeof owner;patch:ClientPermissionPatch;proof:ClientPermissionReviewProof}|null>(null);
 const proposalNow=useRef(proposal);proposalNow.current=proposal;
 const currentProposal=proposal?.owner===owner?proposal:null,pending=pendingOwner===owner;
 useLayoutEffect(()=>{mounted.current=true;composing.current=false;setComposition(false);sending.current=null;setPendingOwner(null);setProposal(null);return()=>{mounted.current=false;sending.current=null;props.onBusyChange?.(false);};},[owner]);
 const target=currentPage?.clients?.find?.(client=>client.id===targetId);
 const available=!!stamp&&!stale&&Number.isSafeInteger(targetId)&&targetId>0&&Number.isSafeInteger(authorityEpoch)&&authorityEpoch>=0&&!!target&&targetId!==currentPage.actor.id;
 function active(){return available&&mounted.current&&ownerNow.current===owner&&live.current.enabled===true&&!target?.disabled&&!composing.current&&root.current?.isConnected&&!root.current.closest('[inert],[aria-disabled="true"]')&&sourceStamp(live.current.currentPage)===stamp;}
 function proofMatches(proof:ClientPermissionReviewProof){return proof.actorId===currentPage.actor.id&&proof.version===currentPage.version&&proof.targetId===targetId&&proof.authorityEpoch===authorityEpoch&&Object.keys(proof).length===4;}
 async function confirm(patch:ClientPermissionPatch,proof:ClientPermissionReviewProof){
  const reviewed=proposalNow.current;if(!active()||!reviewed||reviewed.owner!==owner||!proofMatches(proof)||JSON.stringify(patch)!==JSON.stringify(reviewed.patch)||sending.current||typeof live.current.onConfirm!=='function')throw new Error('Confirmation unavailable');
  const ticket={};sending.current=ticket;live.current.onBusyChange?.(true);setPendingOwner(owner);
  try{await live.current.onConfirm(patch,{...proof});}
  finally{if(mounted.current&&ownerNow.current===owner&&sending.current===ticket){sending.current=null;live.current.onBusyChange?.(false);setPendingOwner(null);}}
 }
 return <section ref={root} className="client-permission-editor" aria-label="클라이언트 권한 편집" onCompositionStart={()=>{composing.current=true;setComposition(true);}} onCompositionEnd={()=>{composing.current=false;setComposition(false);}}>
  <h2>클라이언트 권한 변경</h2><p className="client-permission-editor__notice">{props.confirmationReady===true&&hasConfirm?'변경 내용을 검토한 뒤 내 비밀번호로 확인합니다.':'저장 기능은 아직 연결되지 않았습니다. 변경한 권한을 편집하고 검토할 수 있습니다.'}</p>
  {!hasConfirm&&<p>로컬 검토만 가능합니다. 권한은 저장되지 않습니다.</p>}
  {!available?<p role="alert">현재 계정의 권한 정보를 다시 확인해 주세요.</p>:<>
   <div hidden={!!currentProposal} inert={currentProposal?true:undefined}><ClientPermissionDraft key={sequence.current.serial} currentPage={currentPage} targetId={targetId} scopeToken={scopeToken} authorityEpoch={authorityEpoch} enabled={enabled} busy={pending||!!currentProposal||composition} reviewResetToken={reset} onDirtyChange={props.onDirtyChange} onReview={(patch,proof)=>{
    if(!active()||pending||proposalNow.current?.owner===owner||!proofMatches(proof)||patch.version!==currentPage.version||patch.targetId!==targetId)return;
    const next={owner,patch:structuredClone(patch),proof:{...proof}};proposalNow.current=next;setProposal(next);
   }}/></div>
   {currentProposal&&<div className="client-permission-editor__review"><ClientPermissionChangeReview currentPage={currentPage} targetId={targetId} proposal={currentProposal.patch} authorityEpoch={authorityEpoch} enabled={enabled&&hasConfirm} onConfirm={confirm}/>
    <button type="button" className="client-permission-editor__back" disabled={pending||composition||!enabled||target?.disabled} onClick={()=>{
     if(!active()||pending||sending.current||proposalNow.current?.owner!==owner)return;
     proposalNow.current=null;setProposal(null);setReset(value=>value+1);
    }}>편집으로 돌아가기</button>
   </div>}
  </>}
 </section>;
}
