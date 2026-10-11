'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import {clientPermissionResourceType,clientPermissionIsPage,CLIENT_PERMISSION_RESOURCES as IDS,type ClientPermissionsPage,type ClientPermissionResourceId} from '@/contracts/client-permissions';
import type {ClientPermissionPatch,ClientPermissionBooleanOperations} from '@/contracts/client-permission-change';
import './client-permission-draft.css';
const OPS=['view','create','edit','delete'] as const;
const LABELS={view:'조회',create:'추가',edit:'수정',delete:'삭제'};
type Proof={actorId:number;version:string;targetId:number;authorityEpoch:number};
export type ClientPermissionDraftProps={currentPage:ClientPermissionsPage;targetId:number;scopeToken:unknown;authorityEpoch:number;enabled?:boolean;busy?:boolean;reviewResetToken?:unknown;onReview:(patch:ClientPermissionPatch,proof:Proof)=>void;onDirtyChange?:(dirty:boolean)=>void};
type Values={resources:Record<ClientPermissionResourceId,ClientPermissionBooleanOperations>;accounts:{create:boolean;delete:boolean}};
function object(value:unknown,keys:readonly string[]):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)throw Error();const row=value as Record<string,unknown>;if(Object.keys(row).length!==keys.length||Object.keys(row).some(k=>!keys.includes(k)))throw Error();return row;}
function validId(value:unknown){if(!Number.isSafeInteger(value)||(value as number)<1)throw Error();return value as number;}
function label(value:unknown){if(typeof value!=='string'||!value.isWellFormed()||[...value].length>250||new TextEncoder().encode(value).length>1000||/[\u0000-\u001f\u007f]/.test(value))throw Error();return value;}
const pageResource=clientPermissionIsPage;
function operations(value:unknown,page:boolean,catalog=false){const row=object(value,OPS);for(const op of OPS){const na=page&&(op==='create'||op==='delete');if(na?row[op]!=='na':catalog?row[op]!=='unset':!['allow','deny','unset'].includes(row[op] as string))throw Error();}return row;}
/** Validate a stored projection, not role or persistent write authority. */
function receipt(value:unknown):ClientPermissionsPage|null{try{
 const row=object(value,['actor','version','canEdit','resources','clients']),actor=object(row.actor,['id','label']);validId(actor.id);label(actor.label);
 if(row.canEdit!==false||typeof row.version!=='string'||!/^sha256:[a-f0-9]{64}$/.test(row.version)||!Array.isArray(row.resources)||row.resources.length!==IDS.length||!Array.isArray(row.clients)||row.clients.length>1000)throw Error();
 row.resources.forEach((raw,i)=>{const r=object(raw,['id','label','type','operations']);if(r.id!==IDS[i]||r.type!==(clientPermissionResourceType(IDS[i])))throw Error();label(r.label);operations(r.operations,pageResource(IDS[i]),true);});
 let previous=0;row.clients.forEach(raw=>{const c=object(raw,['id','label','disabled','resources','accounts']),id=validId(c.id);if(id===actor.id||id<=previous||typeof c.disabled!=='boolean'||!Array.isArray(c.resources)||c.resources.length!==IDS.length)throw Error();previous=id;label(c.label);c.resources.forEach((raw,i)=>{const r=object(raw,['id','operations']);if(r.id!==IDS[i])throw Error();operations(r.operations,pageResource(IDS[i]));});const a=object(c.accounts,['create','delete']);if(typeof a.create!=='boolean'||typeof a.delete!=='boolean')throw Error();});
 return value as ClientPermissionsPage;
 }catch{return null;}}
function initial(page:ClientPermissionsPage,targetId:number):Values|null{const client=page.clients.find(c=>c.id===targetId);if(!client)return null;return {resources:Object.fromEntries(client.resources.map(r=>[r.id,Object.fromEntries(OPS.map(op=>[op,r.operations[op]==='allow']))])) as Values['resources'],accounts:{...client.accounts}};}
const valueKey=(value:Values)=>JSON.stringify(value);
export function ClientPermissionDraft(props:ClientPermissionDraftProps){
 const {currentPage,targetId,scopeToken,authorityEpoch,enabled=false,busy=false,reviewResetToken,onReview,onDirtyChange}=props;
 const consumed=useRef<{key:string;scope:unknown;value:string}|null>(null);
 const root=useRef<HTMLElement>(null),mounted=useRef(false),composing=useRef(false),live=useRef(props);live.current=props;
 const page=receipt(currentPage),baseline=page&&Number.isSafeInteger(targetId)&&targetId>0&&Number.isSafeInteger(authorityEpoch)&&authorityEpoch>=0?initial(page,targetId):null;
 const client=page?.clients.find(c=>c.id===targetId);
 const key=page&&baseline?JSON.stringify({actor:page.actor,version:page.version,resources:page.resources,client}):'';
 const [anchor,setAnchor]=useState({scope:scopeToken,page:currentPage,stale:false});
 const stale=anchor.scope!==scopeToken?anchor.page===currentPage:anchor.stale&&anchor.page===currentPage;
 const [draft,setDraft]=useState({key,scope:scopeToken,values:baseline,serial:0,reviewed:false});
 const current=!!baseline&&!stale;
 const values=current&&(draft.key!==key||draft.scope!==scopeToken)?baseline:current?draft.values:null;
 const dirty=!!values&&!!baseline&&valueKey(values)!==valueKey(baseline);
 const locked=enabled!==true||busy!==false||!!client?.disabled;
 useLayoutEffect(()=>{mounted.current=true;return()=>{mounted.current=false;composing.current=false;live.current.onDirtyChange?.(false);};},[]);
 useLayoutEffect(()=>{if(anchor.scope!==scopeToken||anchor.page!==currentPage)setAnchor({scope:scopeToken,page:currentPage,stale});},[anchor,currentPage,scopeToken,stale]);
 useLayoutEffect(()=>{if(draft.key!==key||draft.scope!==scopeToken||(!current&&draft.values!==null)||(current&&draft.values===null)){composing.current=false;setDraft({key,scope:scopeToken,values:current?baseline:null,serial:0,reviewed:false});}},[key,scopeToken,current,draft.key,draft.scope,draft.values,baseline]);
 const lastReviewReset=useRef(reviewResetToken);
 useLayoutEffect(()=>{if(!Object.is(lastReviewReset.current,reviewResetToken)){lastReviewReset.current=reviewResetToken;consumed.current=null;setDraft(old=>({...old,reviewed:false}));}},[reviewResetToken]);
 const lastDirty=useRef<boolean|undefined>(undefined);
 useLayoutEffect(()=>{if(lastDirty.current!==dirty){lastDirty.current=dirty;if(mounted.current&&live.current.onDirtyChange===onDirtyChange)onDirtyChange?.(dirty);}},[dirty,onDirtyChange]);
 function allowed(node:HTMLElement){const fresh=receipt(live.current.currentPage);const freshClient=fresh?.clients.find(c=>c.id===live.current.targetId);if(!fresh||!freshClient||JSON.stringify({actor:fresh.actor,version:fresh.version,resources:fresh.resources,client:freshClient})!==key||live.current.authorityEpoch!==authorityEpoch)return false;return mounted.current&&live.current===props&&current&&!locked&&!composing.current&&node.isConnected&&!!root.current?.contains(node)&&!node.closest('[inert],[aria-disabled="true"]');}
 function change(node:HTMLElement,update:(old:Values)=>Values){if(!allowed(node)||!values)return;consumed.current=null;const next=update(values);lastDirty.current=!!baseline&&valueKey(next)!==valueKey(baseline);live.current.onDirtyChange?.(lastDirty.current);setDraft({key,scope:scopeToken,values:next,serial:draft.serial+1,reviewed:false});}
 const reviewed=draft.key===key&&draft.scope===scopeToken&&draft.reviewed;
 return <section className="client-permission-draft" ref={root} onCompositionStart={()=>{composing.current=true;}} onCompositionEnd={()=>{composing.current=false;}} aria-label="권한 변경 입력">
 {!current||!page||!values||!client?<p role="alert">현재 계정의 권한 정보를 다시 확인해 주세요.</p>:<div key={key}>
 <h2>{client.label.trim()?client.label:`표시 이름 없음 (계정 ${client.id})`} 권한 변경</h2>
 {client.disabled&&<p role="status">비활성 계정의 권한은 변경할 수 없습니다.</p>}
 {!enabled&&!client.disabled&&<p role="status">현재 권한 변경을 진행할 수 없습니다. 입력한 내용은 이 화면에 유지됩니다.</p>}
 <div className="client-permission-draft__menus">{page.resources.map(r=><fieldset key={r.id} disabled={locked}><legend>{r.label}</legend>{OPS.map(op=>pageResource(r.id)&&(op==='create'||op==='delete')?<span key={op}>{LABELS[op]}: 해당 없음</span>:<label key={op}><input type="checkbox" disabled={locked} aria-label={`${r.label} ${LABELS[op]}`} checked={values.resources[r.id][op]} onChange={event=>{const checked=event.currentTarget.checked;change(event.currentTarget,old=>({...old,resources:{...old.resources,[r.id]:{...old.resources[r.id],[op]:checked}}}));}}/>{LABELS[op]} 허용</label>)}</fieldset>)}</div>
 <fieldset disabled={locked}><legend>계정 관리 위임</legend>{(['create','delete'] as const).map(op=><label key={op}><input type="checkbox" disabled={locked} aria-label={`계정 ${LABELS[op]} 위임`} checked={values.accounts[op]} onChange={event=>{const checked=event.currentTarget.checked;change(event.currentTarget,old=>({...old,accounts:{...old.accounts,[op]:checked}}));}}/>계정 {LABELS[op]} 위임</label>)}</fieldset>
 <p role="status" aria-live="polite">{dirty?'변경한 권한이 있습니다. 검토 후 다음 단계로 진행해 주세요.':'변경한 권한이 없습니다.'}</p>
 <div className="client-permission-draft__actions"><button type="button" disabled={locked||!dirty} onClick={event=>{if(!allowed(event.currentTarget)||!baseline)return;consumed.current=null;lastDirty.current=false;live.current.onDirtyChange?.(false);setDraft({key,scope:scopeToken,values:baseline,serial:draft.serial+1,reviewed:false});}}>변경 취소</button>
 <button type="button" disabled={locked||!dirty||reviewed} onClick={event=>{if(!allowed(event.currentTarget)||!dirty||reviewed||!values||consumed.current?.key===key&&consumed.current.scope===scopeToken&&consumed.current.value===valueKey(values))return;const patch:ClientPermissionPatch={version:page.version,targetId,policyVersion:1,resources:structuredClone(values.resources),accounts:{...values.accounts},mutationId:crypto.randomUUID()};consumed.current={key,scope:scopeToken,value:valueKey(values)};setDraft({...draft,key,scope:scopeToken,values,reviewed:true});onReview(patch,{actorId:page.actor.id,version:page.version,targetId,authorityEpoch});}}>변경 내용 검토</button></div>
 </div>}
 </section>;
}
