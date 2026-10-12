'use client';
import {useRouter} from 'next/navigation';
import {useEffect,useRef,useState} from 'react';
import {readLinkResponseJson} from '@/lib/link-metadata-client';

const FAILURE='로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.';
function wait<T>(operation:Promise<T>,signal:AbortSignal):Promise<T>{
 return new Promise((resolve,reject)=>{
  const abort=()=>reject(new Error(FAILURE));
  signal.addEventListener('abort',abort,{once:true});
  if(signal.aborted){abort();signal.removeEventListener('abort',abort);return;}
  operation.then(value=>{signal.removeEventListener('abort',abort);resolve(value);},()=>{signal.removeEventListener('abort',abort);reject(new Error(FAILURE));});
 });
}
function success(value:unknown):boolean{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==2)return false;
 const row=value as Record<string,unknown>;
 if(row.authenticated!==true||typeof row.expiresAt!=='string')return false;
 const timestamp=Date.parse(row.expiresAt);
 return Number.isFinite(timestamp)&&timestamp>Date.now()&&new Date(timestamp).toISOString()===row.expiresAt;
}
export function OwnedCmsLoginForm({demo}:{demo?:{login:string,password:string}}){
 const router=useRouter(),[login,setLogin]=useState(''),[pending,setPending]=useState(false),[message,setMessage]=useState('');
 const password=useRef<HTMLInputElement>(null),active=useRef<AbortController|null>(null),composition=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;active.current?.abort();if(password.current)password.current.value='';};},[]);
 async function submit(event:React.FormEvent<HTMLFormElement>){
  event.preventDefault();
  if(active.current||composition.current||!mounted.current)return;
  const raw=password.current?.value??'';
  if(!raw||!raw.isWellFormed()||raw.length>4096||new TextEncoder().encode(raw).byteLength>4096){setMessage('비밀번호를 확인해 주세요.');return;}
  if(password.current)password.current.value='';
  await authenticate({login,password:raw});
 }
 async function authenticate(credential:{login:string,password:string}){
  if(active.current||!mounted.current)return;
  const body=JSON.stringify(credential);
  const controller=new AbortController(),signal=AbortSignal.any([controller.signal,AbortSignal.timeout(5000)]);
  active.current=controller;setPending(true);setMessage('');
  const current=()=>mounted.current&&active.current===controller&&!signal.aborted;
  try{
   const operation=fetch('/api/cms/login',{method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',signal,headers:{'Content-Type':'application/json'},body});
   void operation.then(response=>{if(signal.aborted){try{void response.body?.cancel().catch(()=>{});}catch{}}},()=>{});
   const response=await wait(operation,signal);
   if(!current())return;
   if(response.status!==200){setMessage(response.status===401?'아이디 또는 비밀번호를 확인해 주세요.':FAILURE);try{void response.body?.cancel().catch(()=>{});}catch{}return;}
   if(response.redirected||!success(await readLinkResponseJson(response,signal,8192)))throw new Error(FAILURE);
   if(current()){router.replace('/admin/owned-drafts');router.refresh();}
  }catch{if(mounted.current&&active.current===controller)setMessage(FAILURE);}
  finally{if(active.current===controller){active.current=null;if(mounted.current)setPending(false);}controller.abort();}
 }
 return <form className="entry owned-login" aria-busy={pending} onSubmit={submit} onCompositionStart={()=>{composition.current=true;}} onCompositionEnd={()=>{composition.current=false;}}>
  <img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/>
  <h1>위액트 CMS 로그인</h1><p>승인된 위액트 CMS 계정으로 로그인합니다.</p>
  <label>아이디<input name="username" value={login} onChange={event=>setLogin(event.target.value)} autoComplete="username" autoCapitalize="none" required maxLength={60} disabled={pending}/></label>
  <label>비밀번호<input ref={password} name="password" type="password" autoComplete="current-password" required maxLength={4096} disabled={pending}/></label>
  <p role={message?'alert':'status'} aria-live="polite">{message}</p><button className="button button-primary" type="submit" disabled={pending}>{pending?'로그인 중…':'로그인'}</button>
  {demo&&<button className="button" type="button" disabled={pending} onClick={()=>authenticate(demo)}>{pending?'로그인 중…':'데모 계정으로 로그인'}</button>}
  <p><a href="/">CMS 첫 화면</a></p>
 </form>;
}
