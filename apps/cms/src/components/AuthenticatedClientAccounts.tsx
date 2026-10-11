'use client';
import {useCallback,useLayoutEffect,useRef,useState} from 'react';
import {ClientAccountList} from './ClientAccountList';
import type {ClientAccountPage} from '@/contracts/client-accounts';
import type {ClientAccountChangeInput} from '@/contracts/client-account-change';
import type {ClientAccountMutationResult} from '@/contracts/client-account-mutation';
import {clientAccountsValue} from '@/contracts/client-account-values';
import {clientAccountBrowserRead,clientAccountBrowserChange} from '@/lib/client-account-browser';
import {EditorRequestError} from '@/lib/editor/request-error';

function decode(value:ClientAccountPage){try{return clientAccountsValue(value,value.actor.id);}catch{return null;}}
function members(page:ClientAccountPage,exclude:number){return JSON.stringify(page.clients.filter(c=>c.id!==exclude).map(({id,label,disabled,delegation})=>({id,label,disabled,delegation})));}
/** CMS account workflow. Read DTOs remain readonly; the server alone supplies fixture transport readiness. */
export function AuthenticatedClientAccounts({initialPage,writesEnabled=false}:{initialPage:ClientAccountPage;writesEnabled?:boolean}){
 const stamp=JSON.stringify(decode(initialPage)),source=useRef({initialPage,writesEnabled,stamp});source.current={initialPage,writesEnabled,stamp};
 const [page,setPage]=useState(()=>decode(initialPage)),current=useRef(page),epoch=useRef(0),alive=useRef(false),busy=useRef(false),active=useRef(new Set<AbortController>());
 const accepted=useRef<{result:ClientAccountMutationResult;page:ClientAccountPage}|null>(null);
 useLayoutEffect(()=>{alive.current=true;epoch.current++;busy.current=false;accepted.current=null;current.current=decode(initialPage);setPage(current.current);for(const c of active.current)c.abort();active.current.clear();return()=>{alive.current=false;epoch.current++;accepted.current=null;busy.current=false;for(const c of active.current)c.abort();active.current.clear();};},[initialPage,writesEnabled,stamp]);
 const invalidate=useCallback(()=>{epoch.current++;accepted.current=null;current.current=null;setPage(null);for(const c of active.current)c.abort();},[]);
 const call=useCallback(async(input:ClientAccountChangeInput|undefined,external:AbortSignal)=>{
  const before=current.current,expected=epoch.current;
  const valid=()=>alive.current&&epoch.current===expected&&source.current.initialPage===initialPage&&source.current.writesEnabled===writesEnabled&&source.current.stamp===stamp&&JSON.stringify(decode(initialPage))===stamp&&!external.aborted;
  if(!valid()||!before||busy.current)throw new EditorRequestError('SOURCE_UNAVAILABLE');
  if(input&&(!writesEnabled||input.version!==before.version||!before.delegation[input.operation]))throw new EditorRequestError('FORBIDDEN');
  const controller=new AbortController(),abort=()=>controller.abort();external.addEventListener('abort',abort,{once:true});active.current.add(controller);busy.current=true;accepted.current=null;
  let mutated=false;
  try{
   const result=input?await clientAccountBrowserChange(before,input,controller.signal):null;
   if(!valid()||controller.signal.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
   mutated=result!==null;
   const after=await clientAccountBrowserRead(controller.signal);
   if(!valid()||controller.signal.aborted)throw new EditorRequestError('SOURCE_UNAVAILABLE');
   if(after.actor.id!==before.actor.id||after.actor.label!==before.actor.label)throw new EditorRequestError('CONFLICT');
   if(result&&input){
    const target=after.clients.find(c=>c.id===result.targetId),old=before.clients.find(c=>c.id===result.targetId);
    if(result.actorId!==before.actor.id||result.operation!==input.operation||result.mutationId!==input.mutationId||result.version===before.version||after.version!==result.version||!target||members(after,result.targetId)!==members(before,result.targetId)||(input.operation==='create'?(!!old||target.disabled||target.label!==input.displayName||target.delegation.create||target.delegation.delete):(!old||!target.disabled||target.id!==input.targetId||target.label!==old.label||JSON.stringify(target.delegation)!==JSON.stringify(old.delegation))))throw new EditorRequestError('CONFLICT');
    accepted.current={result,page:after};return result;
   }
   current.current=after;return after;
  }catch(error){
   if(valid()&&(mutated||error instanceof EditorRequestError&&['AUTH_REQUIRED','FORBIDDEN'].includes(error.code)))invalidate();
   throw error instanceof EditorRequestError?error:new EditorRequestError('SOURCE_UNAVAILABLE');
  }finally{external.removeEventListener('abort',abort);active.current.delete(controller);if(epoch.current===expected)busy.current=false;}
 },[initialPage,writesEnabled,stamp,invalidate]);
 const onRead=useCallback((signal:AbortSignal)=>call(undefined,signal) as Promise<ClientAccountPage>,[call]);
 const onConfirm=useCallback((input:ClientAccountChangeInput,signal:AbortSignal)=>call(input,signal) as Promise<ClientAccountMutationResult>,[call]);
 const onComplete=useCallback((result:ClientAccountMutationResult)=>{
  const safe=accepted.current,keys=['actorId','operation','targetId','version','mutationId','replayed'] as const;
  if(!alive.current||!safe||source.current.initialPage!==initialPage||source.current.writesEnabled!==writesEnabled||JSON.stringify(decode(initialPage))!==stamp||!result||Reflect.ownKeys(result).length!==keys.length||keys.some(key=>result[key]!==safe.result[key]))return;
  accepted.current=null;current.current=safe.page;setPage(safe.page);
 },[initialPage,writesEnabled,stamp]);
 if(!page)return <section aria-label="클라이언트 계정"><p role="status">현재 계정 목록을 확인할 수 없습니다. 로그인과 권한을 다시 확인해 주세요.</p><a href="/admin/client-accounts">로그인과 권한 다시 확인</a></section>;
 return <ClientAccountList initialPage={page} scopeToken={`${page.actor.id}:${page.version}`} onRead={onRead} ready={writesEnabled} onConfirm={writesEnabled?onConfirm:undefined} onComplete={onComplete}/>;
}
