'use client';
import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {PermissionMatrixWorkspace} from './PermissionMatrixWorkspace';
import type {ClientPermissionsPage} from '@/contracts/client-permissions';
import type {ClientPermissionChangeInput} from '@/contracts/client-permission-change';
import type {ClientPermissionMutationResult} from '@/contracts/client-permission-mutation';
import {clientPermissionsValue} from '@/contracts/client-permission-values';
import {clientPermissionBrowserRead,clientPermissionBrowserChange} from '@/lib/client-permission-browser';
import {EditorRequestError} from '@/lib/editor/request-error';

function decode(value:ClientPermissionsPage){try{return clientPermissionsValue(value,value.actor.id);}catch{return null;}}
function members(page:ClientPermissionsPage,exclude:number){return JSON.stringify(page.clients.filter(c=>c.id!==exclude));}
/** CMS permission workflow. Read DTOs remain readonly; the server alone supplies fixture transport readiness. */
export function AuthenticatedClientPermissions({initialPage,writesEnabled=false}:{initialPage:ClientPermissionsPage;writesEnabled?:boolean}){
 const stamp=JSON.stringify(decode(initialPage)),source=useRef({initialPage,writesEnabled,stamp}),rejectedSource=useRef<ClientPermissionsPage|null>(null);
 if(source.current.initialPage===initialPage&&source.current.stamp!==stamp)rejectedSource.current=initialPage;
 source.current={initialPage,writesEnabled,stamp};
 const [page,setPage]=useState(()=>decode(initialPage)),current=useRef(page),epoch=useRef(0),alive=useRef(false),busy=useRef(false),active=useRef(new Set<AbortController>());
 const root=useRef<HTMLElement>(null),composing=useRef(false),refreshFlight=useRef<{controller:AbortController;timer:ReturnType<typeof setTimeout>|null;finish:()=>void}|null>(null);
 const [refreshing,setRefreshing]=useState(false),[refreshError,setRefreshError]=useState(false),[refreshed,setRefreshed]=useState(false);
 const stopRefresh=useCallback(()=>{const item=refreshFlight.current;refreshFlight.current=null;if(item){if(item.timer)clearTimeout(item.timer);item.controller.abort();item.finish();}},[]);
 const accepted=useRef<{result:ClientPermissionMutationResult;page:ClientPermissionsPage}|null>(null);
 useLayoutEffect(()=>{alive.current=true;epoch.current++;stopRefresh();setRefreshing(false);setRefreshError(false);setRefreshed(false);composing.current=false;busy.current=false;accepted.current=null;current.current=rejectedSource.current===initialPage?null:decode(initialPage);setPage(current.current);for(const c of active.current)c.abort();active.current.clear();return()=>{alive.current=false;epoch.current++;stopRefresh();accepted.current=null;busy.current=false;for(const c of active.current)c.abort();active.current.clear();};},[initialPage,writesEnabled,stamp,stopRefresh]);
 const invalidate=useCallback(()=>{epoch.current++;accepted.current=null;current.current=null;setPage(null);for(const c of active.current)c.abort();},[]);
 const call=useCallback(async(input:ClientPermissionChangeInput|undefined,external:AbortSignal)=>{
  const before=current.current,expected=epoch.current;
  const valid=()=>alive.current&&epoch.current===expected&&source.current.initialPage===initialPage&&source.current.writesEnabled===writesEnabled&&source.current.stamp===stamp&&JSON.stringify(decode(initialPage))===stamp&&!external.aborted;
  if(!valid()||!before||busy.current)throw new EditorRequestError('SOURCE_UNAVAILABLE');
  if(input&&(!writesEnabled||input.version!==before.version||!before.clients.some(c=>c.id===input.targetId&&!c.disabled&&c.id!==before.actor.id)))throw new EditorRequestError('FORBIDDEN');
  const controller=new AbortController(),abort=()=>controller.abort();external.addEventListener('abort',abort,{once:true});active.current.add(controller);busy.current=true;accepted.current=null;
  let mutated=false;
  try{
   const result=input?await clientPermissionBrowserChange(before,input,controller.signal):null;
   if(!valid()||controller.signal.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
   mutated=result!==null;
   const after=clientPermissionsValue(await clientPermissionBrowserRead(controller.signal),before.actor.id);
   if(!valid()||controller.signal.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
   if(after.actor.id!==before.actor.id||after.actor.label!==before.actor.label)throw new EditorRequestError('CONFLICT');
   if(result&&input){
    const target=after.clients.find(c=>c.id===result.targetId),old=before.clients.find(c=>c.id===result.targetId);
    if(result.actorId!==before.actor.id||result.targetId!==input.targetId||result.mutationId!==input.mutationId||result.version===before.version||after.version!==result.version||!target||!old||target.disabled!==old.disabled||target.label!==old.label||JSON.stringify(after.resources)!==JSON.stringify(before.resources)||members(after,result.targetId)!==members(before,result.targetId))throw new EditorRequestError('CONFLICT');
    const desired=structuredClone(old);
    for(const change of result.changes){
     if(change.resource==='accounts'){if(change.operation!=='create'&&change.operation!=='delete')throw new EditorRequestError('CONFLICT');desired.accounts[change.operation]=change.after==='allow';}
     else{const row=desired.resources.find(r=>r.id===change.resource);if(!row)throw new EditorRequestError('CONFLICT');row.operations[change.operation]=change.after;}
    }
    if(JSON.stringify(target)!==JSON.stringify(desired))throw new EditorRequestError('CONFLICT');
    accepted.current={result,page:after};return result;
   }
   return after;
  }catch(error){
   if(valid()&&(mutated||error instanceof EditorRequestError&&['AUTH_REQUIRED','FORBIDDEN'].includes(error.code)))invalidate();
   throw error instanceof EditorRequestError?error:new EditorRequestError('SOURCE_UNAVAILABLE');
  }finally{external.removeEventListener('abort',abort);active.current.delete(controller);if(epoch.current===expected)busy.current=false;}
 },[initialPage,writesEnabled,stamp,invalidate]);
 async function refresh(){
  if(refreshFlight.current||composing.current||!alive.current||!root.current?.isConnected||root.current.closest('[inert], [aria-disabled="true"]'))return;
  if(source.current.initialPage!==initialPage||source.current.writesEnabled!==writesEnabled||source.current.stamp!==stamp||JSON.stringify(decode(initialPage))!==stamp){rejectedSource.current=initialPage;invalidate();return;}
  const before=current.current;if(!before)return;
  // Discard local review/credentials and any accepted older mutation before reading.
  epoch.current++;accepted.current=null;for(const c of active.current)c.abort();active.current.clear();busy.current=false;
  const expected=epoch.current,controller=new AbortController();let finish!:()=>void;
  const interrupted=new Promise<null>(resolve=>{finish=()=>resolve(null);});
  const item={controller,timer:null as ReturnType<typeof setTimeout>|null,finish};refreshFlight.current=item;
  const valid=()=>alive.current&&root.current?.isConnected&&!root.current.closest('[inert], [aria-disabled="true"]')&&refreshFlight.current===item&&epoch.current===expected&&source.current.initialPage===initialPage&&source.current.writesEnabled===writesEnabled&&source.current.stamp===stamp&&JSON.stringify(decode(initialPage))===stamp&&!controller.signal.aborted;
  setRefreshing(true);setRefreshError(false);setRefreshed(false);
  item.timer=setTimeout(()=>{if(refreshFlight.current!==item)return;stopRefresh();if(alive.current){busy.current=false;setRefreshing(false);setRefreshError(true);}},5000);
  try{
   const after=await Promise.race([call(undefined,controller.signal) as Promise<ClientPermissionsPage>,interrupted]);
   if(!after||!valid()){if(refreshFlight.current===item){stopRefresh();if(alive.current){setRefreshing(false);setRefreshError(true);if(JSON.stringify(decode(initialPage))!==stamp){rejectedSource.current=initialPage;invalidate();}}}return;}
   current.current=after;setPage(after);setRefreshing(false);setRefreshed(true);stopRefresh();
  }catch{
   if(refreshFlight.current!==item)return;stopRefresh();if(!alive.current)return;
   setRefreshing(false);setRefreshError(true);
   if(JSON.stringify(decode(initialPage))!==stamp){rejectedSource.current=initialPage;invalidate();}
  }
 }
 const onConfirm=useCallback((input:ClientPermissionChangeInput,signal:AbortSignal)=>call(input,signal) as Promise<ClientPermissionMutationResult>,[call]);
 const onComplete=useCallback((result:ClientPermissionMutationResult)=>{
  const safe=accepted.current,keys=['actorId','targetId','version','mutationId','changes','replayed'] as const;
  if(!alive.current||!safe||source.current.initialPage!==initialPage||source.current.writesEnabled!==writesEnabled||JSON.stringify(decode(initialPage))!==stamp||!result||Reflect.ownKeys(result).length!==keys.length||keys.some(key=>key==='changes'?JSON.stringify(result.changes.map(c=>[c.resource,c.operation,c.before,c.after]))!==JSON.stringify(safe.result.changes.map(c=>[c.resource,c.operation,c.before,c.after])):result[key]!==safe.result[key]))return;
  accepted.current=null;current.current=safe.page;setPage(safe.page);
 },[initialPage,writesEnabled,stamp]);
 if(!page)return <section aria-label="메뉴 권한"><p role="status">현재 권한 설정을 확인할 수 없습니다. 로그인과 권한을 다시 확인해 주세요.</p><a href="/admin/client-permissions">로그인과 권한 다시 확인</a></section>;
 return <section ref={root} aria-label="메뉴 권한 설정" aria-busy={refreshing} onCompositionStartCapture={()=>{composing.current=true;}} onCompositionEndCapture={()=>{composing.current=false;}}>
  <div style={{maxWidth:1120,margin:'auto',padding:'16px 20px'}}>
   <button type="button" disabled={refreshing} onClick={()=>void refresh()}>권한 새로고침</button>
   {refreshing&&<p role="status"><span className="client-permission-confirmation__spinner" aria-hidden="true"/>권한 설정을 새로 확인하고 있습니다.</p>}
   {refreshed&&<p role="status">최신 권한 설정을 확인했습니다.</p>}
   {refreshError&&<p role="alert">권한 설정을 새로 읽지 못했습니다. 다시 시도해 주세요. 이전에 확인한 설정이 표시되어 있습니다.</p>}
  </div>
  {!refreshing&&<PermissionMatrixWorkspace key={epoch.current} initialPage={page} allowDraftReview ready={writesEnabled&&!refreshError} onConfirm={writesEnabled&&!refreshError?onConfirm:undefined} onComplete={onComplete}/>}
 </section>;
}
