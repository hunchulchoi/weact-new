'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import {MAX_CLIENT_ACCOUNTS,type ClientAccountPage,type ClientAccountDelegation} from '@/contracts/client-accounts';
import {EditorRequestError} from '@/lib/editor/request-error';
import './client-account-list.css';
import {ClientAccountDraft} from './ClientAccountDraft';
import type {ClientAccountChangeInput} from '@/contracts/client-account-change';
import type {ClientAccountMutationResult} from '@/contracts/client-account-mutation';
const ERROR='계정 목록을 불러오지 못했습니다. 다시 시도해 주세요.';
const protectionLabels={self:'자기 계정 보호',last_account_manager:'마지막 계정 관리 담당자 보호'};
function exact(value:unknown,keys:string[]):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));}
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
function shownLabel(row:{id:number;label:string}){return row.label===''?'표시 이름 없음 (계정 '+row.id+')':row.label;}
function safe(value:unknown):ClientAccountPage|null{try{return pageValue(value);}catch{return null;}}
type Props={initialPage:ClientAccountPage;scopeToken:unknown;onRead?:(signal:AbortSignal)=>Promise<ClientAccountPage>;onAuthorityDenied?:(status:401|403)=>void;ready?:boolean;onConfirm?:(input:ClientAccountChangeInput,signal:AbortSignal)=>Promise<ClientAccountMutationResult>;onComplete?:(result:ClientAccountMutationResult)=>void};
type State={source:ClientAccountPage;scope:unknown;reader:Props['onRead'];page:ClientAccountPage|null;loading:boolean;denied:boolean;error:string|null};
export function ClientAccountList({initialPage,scopeToken,onRead,onAuthorityDenied,ready=false,onConfirm,onComplete}:Props){
 const root=useRef<HTMLElement>(null),composing=useRef(false),pending=useRef(false),generation=useRef(0),controller=useRef<AbortController|null>(null);
 const latest=useRef({initialPage,scopeToken,onRead,onAuthorityDenied});latest.current={initialPage,scopeToken,onRead,onAuthorityDenied};
 const baseline=useRef({source:initialPage,scope:scopeToken,reader:onRead});
 const initial=()=>({source:initialPage,scope:scopeToken,reader:onRead,page:safe(initialPage),loading:false,denied:false,error:safe(initialPage)?null:ERROR});
 const [state,setState]=useState<State>(initial);
 useLayoutEffect(()=>{
  const previous=baseline.current,reused=previous.source===initialPage&&(previous.scope!==scopeToken||previous.reader!==onRead);baseline.current={source:initialPage,scope:scopeToken,reader:onRead};
  generation.current++;controller.current?.abort();pending.current=false;composing.current=false;setState(reused?{...initial(),page:null,error:'계정 목록을 다시 확인해 주세요.'}:initial());
  return()=>{generation.current++;controller.current?.abort();pending.current=false;};
 },[initialPage,scopeToken,onRead]);
 const visible=state.source===initialPage&&state.scope===scopeToken&&state.reader===onRead?state:state.source===initialPage?{...initial(),page:null,error:null}:initial();
 async function refresh(){
  const expected=safe(initialPage);
  if(!onRead||!expected||pending.current||visible.denied||composing.current||!root.current?.isConnected||root.current.closest('[inert], [aria-disabled="true"]'))return;
  const source=initialPage,scope=scopeToken,reader=onRead,epoch=++generation.current,request=new AbortController();controller.current?.abort();controller.current=request;pending.current=true;
  const current=()=>generation.current===epoch&&latest.current.initialPage===source&&latest.current.scopeToken===scope&&latest.current.onRead===reader;
  setState({source,scope,reader,page:null,loading:true,denied:false,error:null});
  let timedOut=false,rejectAbort!:(cause:Error)=>void;
  const aborted=new Promise<never>((_,reject)=>{rejectAbort=reject;});
  const onAbort=()=>rejectAbort(new Error());request.signal.addEventListener('abort',onAbort,{once:true});
  const timer=setTimeout(()=>{timedOut=true;request.abort();},15000);
  try{
   const value=pageValue(await Promise.race([reader(request.signal),aborted]));
   if(!current()||request.signal.aborted)return;
   if(value.actor.id!==expected.actor.id)throw new Error();
   setState({source,scope,reader,page:value,loading:false,denied:false,error:null});
  }catch(cause){
   if(!current()||request.signal.aborted&&!timedOut)return;
   const status=!timedOut&&cause instanceof EditorRequestError?(cause.code==='AUTH_REQUIRED'?401:cause.code==='FORBIDDEN'?403:null):null;
   setState({source,scope,reader,page:null,loading:false,denied:status!==null,error:status===401?'로그인이 필요합니다.':status===403?'클라이언트 계정을 열람할 권한이 없습니다.':ERROR});
   if(status!==null)latest.current.onAuthorityDenied?.(status);
  }finally{clearTimeout(timer);request.signal.removeEventListener('abort',onAbort);if(current())pending.current=false;}
 }
 const page=visible.page;
 return <section ref={root} className="client-account-list" aria-label="클라이언트 계정 목록" onCompositionStartCapture={()=>{composing.current=true;}} onCompositionEndCapture={()=>{composing.current=false;}}>
  <div className="client-account-list__heading"><h2>클라이언트 계정</h2>{onRead&&safe(initialPage)&&!visible.denied&&<button type="button" className="button" disabled={visible.loading} onClick={()=>void refresh()}>계정 목록 새로고침</button>}</div>
  <p>계정 추가·삭제 위임은 메뉴의 콘텐츠 추가·수정·삭제 권한과 별개입니다.</p>
  <p>{ready&&onConfirm?'개발자 계정은 이 목록에 포함되지 않습니다. 계정 변경은 현재 위임 범위에서 저장 단계에 다시 확인합니다.':'개발자 계정은 이 목록에 포함되지 않습니다. 이 화면에서 계정이나 권한을 변경할 수 없습니다.'}</p>
  {visible.loading&&<p role="status">계정 목록을 불러오는 중…</p>}{visible.error&&<p role="alert">{visible.error}</p>}
  {page&&<><p className="client-account-list__actor">현재 계정: {shownLabel(page.actor)}</p><section aria-label="현재 계정의 계정 관리 위임" className="client-account-list__delegation"><h3>현재 계정의 계정 관리 위임</h3><p>계정 추가 {page.delegation.create?'허용':'허용 안 됨'}</p><p>계정 삭제 {page.delegation.delete?'허용':'허용 안 됨'}</p></section>
   <ClientAccountDraft page={page} scopeToken={scopeToken} ready={ready} onConfirm={onConfirm} onComplete={onComplete}/>
   {page.clients.length===0?<p role="status">표시할 클라이언트 계정이 없습니다.</p>:<><p>클라이언트 계정 {page.clients.length}개</p><table><caption>클라이언트 계정별 현재 위임과 보호 사유</caption><thead><tr><th scope="col">이름</th><th scope="col">계정 상태</th><th scope="col">계정 추가 위임</th><th scope="col">계정 삭제 위임</th><th scope="col">보호 사유</th></tr></thead><tbody>{page.clients.map(row=><tr key={row.id}><th scope="row">{shownLabel(row)}</th><td data-label="계정 상태">{row.disabled?'비활성':'활성'}</td><td data-label="계정 추가 위임">{row.delegation.create?'허용':'허용 안 됨'}</td><td data-label="계정 삭제 위임">{row.delegation.delete?'허용':'허용 안 됨'}</td><td data-label="보호 사유">{row.protectedReasons.length?<ul>{row.protectedReasons.map(reason=><li key={reason}>{protectionLabels[reason]}</li>)}</ul>:'등록된 보호 사유 없음'}</td></tr>)}</tbody></table></>}
  </>}
 </section>;
}
