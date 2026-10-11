'use client';
import {useLayoutEffect,useMemo,useRef,useState} from 'react';
import {clientPermissionResourceType,CLIENT_PERMISSION_RESOURCES,type ClientPermissionsPage} from '@/contracts/client-permissions';
import {ClientPermissionEditor} from './ClientPermissionEditor';
import {ClientPermissionWorkflow} from './ClientPermissionWorkflow';
import type {ClientPermissionChangeInput} from '@/contracts/client-permission-change';
import type {ClientPermissionMutationResult} from '@/contracts/client-permission-mutation';
import './permission-matrix-workspace.css';

const IDS=CLIENT_PERMISSION_RESOURCES;
const OPS=['view','create','edit','delete'] as const;
const LABELS={view:'조회',create:'추가',edit:'수정',delete:'삭제'};
const STATES={allow:'허용',deny:'명시 거부',unset:'미설정 · 거부',na:'해당 없음'};
const ERROR='권한 정보를 확인할 수 없습니다. 다시 화면을 열어 주세요.';
function object(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)throw new Error();const row=value as Record<string,unknown>;
 if(Object.keys(row).length!==keys.length||Object.keys(row).some(key=>!keys.includes(key)))throw new Error();return row;
}
function id(value:unknown):number{if(!Number.isSafeInteger(value)||(value as number)<1)throw new Error();return value as number;}
function label(value:unknown):string{if(typeof value!=='string'||!value.isWellFormed()||[...value].length>250||new TextEncoder().encode(value).length>1000||/[\u0000-\u001f\u007f]/.test(value))throw new Error();return value;}
function permission(value:unknown,page:boolean,catalog=false){
 const row=object(value,[...OPS]);for(const key of OPS){if(typeof row[key]!=='string'||!Object.hasOwn(STATES,row[key]))throw new Error();
  const na=page&&(key==='create'||key==='delete');if(na?row[key]!=='na':catalog?row[key]!=='unset':row[key]==='na')throw new Error();
 }return {...row} as Record<typeof OPS[number],keyof typeof STATES>;
}
/** Display settings only. This component never turns them into editor or write authority. */
function reviewed(value:unknown):ClientPermissionsPage|null{try{
 const row=object(value,['actor','version','canEdit','resources','clients']),actor=object(row.actor,['id','label']),actorId=id(actor.id);
 if(row.canEdit!==false||typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version)||!Array.isArray(row.resources)||row.resources.length!==IDS.length||!Array.isArray(row.clients)||row.clients.length>1000)throw new Error();
 const seen=new Set<string>();const resources=row.resources.map((raw,index)=>{const r=object(raw,['id','label','type','operations']);
  if(typeof r.id!=='string'||r.id!==IDS[index]||seen.has(r.id))throw new Error();seen.add(r.id);
  const type=clientPermissionResourceType(r.id);if(r.type!==type)throw new Error();
  return {id:r.id,label:label(r.label),type,operations:permission(r.operations,type==='page',true)};
 });
 const targets=new Set<number>();let previousId=0;const clients=row.clients.map(raw=>{const client=object(raw,['id','label','disabled','resources','accounts']),clientId=id(client.id);
  if(clientId===actorId||clientId<=previousId||targets.has(clientId)||typeof client.disabled!=='boolean'||!Array.isArray(client.resources)||client.resources.length!==resources.length)throw new Error();targets.add(clientId);previousId=clientId;
  const accounts=object(client.accounts,['create','delete']);if(typeof accounts.create!=='boolean'||typeof accounts.delete!=='boolean')throw new Error();
  const clientRows=new Set<string>();const policy=client.resources.map((rawPolicy,index)=>{const entry=object(rawPolicy,['id','operations']);
   const resource=resources.find(r=>r.id===entry.id);if(!resource||resource.id!==IDS[index]||clientRows.has(resource.id))throw new Error();clientRows.add(resource.id);
   return {id:resource.id,operations:permission(entry.operations,resource.type==='page')};
  });
  return {id:clientId,label:label(client.label),disabled:client.disabled,resources:policy,accounts:{create:accounts.create,delete:accounts.delete}};
 });
 return {actor:{id:actorId,label:label(actor.label)},version:row.version,canEdit:false,resources,clients} as ClientPermissionsPage;
 }catch{return null;}}

function clientLabel(client:{id:number;label:string}){return client.label.trim()?client.label:`이름 미설정 · 계정 ${client.id}`;}

export function PermissionMatrixWorkspace({initialPage,allowDraftReview=false,ready=false,onConfirm,onComplete}:{initialPage:ClientPermissionsPage;allowDraftReview?:boolean;ready?:boolean;
 onConfirm?:(input:ClientPermissionChangeInput,signal:AbortSignal)=>Promise<ClientPermissionMutationResult>;onComplete?:(result:ClientPermissionMutationResult)=>void}){
 const parsed=reviewed(initialPage),receiptKey=parsed?JSON.stringify(parsed):null;
 const page=useMemo(()=>parsed,[initialPage,receiptKey]);
 const current=useRef(initialPage);current.current=initialPage;
 const [selection,setSelection]=useState<{owner:ClientPermissionsPage;receiptKey:string;id:number}|null>(null);
 useLayoutEffect(()=>{setSelection(null);},[initialPage,receiptKey]);
 const selected=page&&selection?.owner===initialPage&&selection.receiptKey===receiptKey?page.clients.find(client=>client.id===selection.id):null;
 const scopeToken=useMemo(()=>({receipt:initialPage,receiptKey,actorId:page?.actor.id,version:page?.version,targetId:selected?.id,optIn:allowDraftReview===true,ready,onConfirm}),[initialPage,receiptKey,selected?.id,allowDraftReview,ready,onConfirm]);
 const authority=useRef({scopeToken,epoch:0});if(authority.current.scopeToken!==scopeToken)authority.current={scopeToken,epoch:authority.current.epoch+1};
 const navigation=useRef({scopeToken,dirty:false,busy:false,composing:false});
 const [blocked,setBlocked]=useState<{scopeToken:unknown;busy:boolean;composing:boolean}>({scopeToken,busy:false,composing:false});
 if(navigation.current.scopeToken!==scopeToken)navigation.current={scopeToken,dirty:false,busy:false,composing:false};
 const callbacks=useMemo(()=>({dirty:(value:boolean)=>{if(authority.current.scopeToken===scopeToken)navigation.current.dirty=value;},busy:(value:boolean)=>{if(authority.current.scopeToken!==scopeToken)return;navigation.current.busy=value;setBlocked({scopeToken,busy:value,composing:navigation.current.composing});}}),[scopeToken]);
 const navigationBlocked=blocked.scopeToken===scopeToken&&(blocked.busy||blocked.composing);
 const confirmationReady=allowDraftReview===true&&ready===true&&typeof onConfirm==='function';
 return <div className="permission-matrix-workspace" onCompositionStartCapture={()=>{if(authority.current.scopeToken!==scopeToken)return;navigation.current.composing=true;setBlocked({scopeToken,busy:navigation.current.busy,composing:true});}} onCompositionEndCapture={()=>{if(authority.current.scopeToken!==scopeToken)return;navigation.current.composing=false;setBlocked({scopeToken,busy:navigation.current.busy,composing:false});}}>
  <header className="permission-matrix-workspace__header"><a href="/" aria-label="위액트 홈페이지"><img src="/brand/weact-logo.svg" alt="WEACT" width={149} height={81}/></a><nav aria-label="관리 화면"><a href="/admin/dashboard">대시보드</a><a href="/admin">콘텐츠 관리</a></nav></header>
  <main id="main" className="permission-matrix-workspace__main"><h1>메뉴 권한 확인</h1>
   {!page?<p role="alert">{ERROR}</p>:<>
    <p className="permission-matrix-workspace__actor">{page.actor.label} · 개발자 정책 조회</p>
    <p>{confirmationReady?'현재 메뉴별 권한을 확인하고 변경안을 검토할 수 있습니다. 저장 전에 내 비밀번호를 다시 확인합니다.':'현재 메뉴별 권한 설정을 읽기 전용으로 확인합니다.'}</p>
    {page.clients.length===0?<p>조회할 클라이언트 계정이 없습니다.</p>:<label className="permission-matrix-workspace__target">권한을 확인할 계정<select value={selected?.id??''} disabled={navigationBlocked} onChange={event=>{
     if(current.current!==initialPage||authority.current.scopeToken!==scopeToken||JSON.stringify(reviewed(current.current))!==receiptKey||!event.currentTarget.isConnected||event.currentTarget.closest('[inert],[aria-disabled="true"]'))return;
     const raw=event.currentTarget.value,previous=selected?String(selected.id):'';
     const restore=()=>{event.currentTarget.value=previous;};
     if(raw===previous)return;
     if(navigation.current.busy||navigation.current.composing){restore();return;}
     const target=raw===''?null:page.clients.find(client=>String(client.id)===raw);if(raw!==''&&!target){restore();return;}
     if(navigation.current.dirty&&!window.confirm('저장하지 않은 권한 변경이 있습니다. 다른 계정을 선택할까요?')){restore();return;}
     // Recheck the authoritative frame after confirmation before discarding local input.
     if(current.current!==initialPage||authority.current.scopeToken!==scopeToken||JSON.stringify(reviewed(current.current))!==receiptKey||navigation.current.busy||navigation.current.composing||!event.currentTarget.isConnected||event.currentTarget.closest('[inert],[aria-disabled="true"]')){restore();return;}
     navigation.current.dirty=false;
     if(!target){setSelection(null);return;}
     if(receiptKey)setSelection({owner:initialPage,receiptKey,id:target.id});
    }}><option value="">계정을 선택해 주세요</option>{page.clients.map(client=><option key={client.id} value={client.id}>{clientLabel(client)}{client.disabled?' · 비활성':''}</option>)}</select></label>}
    {!selected&&page.clients.length>0&&<p>계정을 선택하면 메뉴별 권한을 확인할 수 있습니다.</p>}
    {selected&&<section aria-label="선택한 계정 권한" className="permission-matrix-workspace__policy"><h2>{clientLabel(selected)}</h2>{selected.disabled&&<p className="permission-matrix-workspace__disabled">비활성 계정</p>}
     <p>표시된 설정은 실행 권한을 보장하지 않습니다. 계정 상태와 현재 작업 권한을 함께 확인해야 합니다.</p>
     <div className="permission-matrix-workspace__scroll" role="region" aria-label="메뉴 권한 표" tabIndex={0}><table aria-label={`${clientLabel(selected)} 메뉴 권한`}><thead><tr><th scope="col">메뉴</th>{OPS.map(op=><th key={op} scope="col">{LABELS[op]}</th>)}</tr></thead><tbody>{page.resources.map(resource=>{
      const policy=selected.resources.find(row=>row.id===resource.id)!;
      return <tr key={resource.id} data-resource-id={resource.id}><th scope="row">{resource.label}</th>{OPS.map(op=><td key={op}><span className={`permission-matrix-workspace__state permission-matrix-workspace__state--${policy.operations[op]}`}>{STATES[policy.operations[op]]}</span></td>)}</tr>;
     })}</tbody></table></div>
     <ul className="permission-matrix-workspace__legend"><li>미설정은 기본 거부이며, 명시 거부는 허용과 구분됩니다.</li><li>안내 페이지 자체의 추가·삭제는 해당 없음입니다. 본문 안의 내용을 지우는 작업과 다릅니다.</li><li>계정 관리와 후원 현황 권한은 메뉴별 권한과 별개입니다.</li><li>개체 관리 권한은 비공개 관리 화면에 적용됩니다. 공개 가족을 기다려요 목록은 공개 상태 필터로 구분됩니다.</li></ul>
    </section>}
    {selected&&allowDraftReview===true&&!selected.disabled&&selected.id!==page.actor.id&&<section className="permission-matrix-workspace__review" aria-label="로컬 변경안 검토">
     <h2>{confirmationReady?'메뉴 권한 변경':'변경안 검토 · 아직 저장되지 않음'}</h2>
     {ready===true&&typeof onConfirm==='function'?<ClientPermissionWorkflow key={authority.current.epoch} page={initialPage} targetId={selected.id} scopeToken={scopeToken} authorityEpoch={authority.current.epoch}
      ready onDirtyChange={callbacks.dirty} onBusyChange={callbacks.busy} onConfirm={onConfirm} onComplete={onComplete}/>:<ClientPermissionEditor key={authority.current.epoch} currentPage={initialPage} targetId={selected.id} scopeToken={scopeToken} authorityEpoch={authority.current.epoch} onDirtyChange={callbacks.dirty} onBusyChange={callbacks.busy} enabled/>}
    </section>}
   </>}
  </main>
 </div>;
}
