'use client';
import {useLayoutEffect,useRef,useState} from 'react';
import {LOGOUT_ERROR,navigateAfterLogout,requestLogout} from '@/lib/logout-client';
/** No identity or cookie props: only the server logout command validates the session. */
export function EntryLogout({blocked=false,onBeforeLogout,onBusyChange}:{blocked?:boolean;onBeforeLogout?:()=>boolean;onBusyChange?:(busy:boolean)=>void}={}){
 const callbacks=useRef({blocked,onBeforeLogout,onBusyChange});callbacks.current={blocked,onBeforeLogout,onBusyChange};
 const [pending,setPending]=useState(false),[error,setError]=useState<string|null>(null);
 const sending=useRef(false),mounted=useRef(false),active=useRef<AbortController|null>(null),generation=useRef(0);
 useLayoutEffect(()=>{mounted.current=true;generation.current++;sending.current=false;setPending(false);return()=>{mounted.current=false;generation.current++;active.current?.abort();sending.current=false;callbacks.current.onBusyChange?.(false);};},[]);
 async function logout(){
  if(sending.current||callbacks.current.blocked||callbacks.current.onBeforeLogout?.()===false)return;
  const initiated=generation.current,controller=new AbortController();active.current=controller;sending.current=true;callbacks.current.onBusyChange?.(true);setPending(true);setError(null);let completed=false;
  try{
   await requestLogout(controller.signal);
   if(controller.signal.aborted || !mounted.current||generation.current!==initiated)return;
   completed=true;navigateAfterLogout();
  }catch{if(!controller.signal.aborted && mounted.current&&generation.current===initiated)setError(LOGOUT_ERROR);}
  finally{if(!completed && mounted.current&&generation.current===initiated){sending.current=false;setPending(false);callbacks.current.onBusyChange?.(false);}if(active.current===controller)active.current=null;}
 }
 return <section aria-label="현재 로그인 종료"><button type="button" className="button" disabled={pending||blocked} aria-describedby={pending?'entry-logout-status':undefined} onClick={()=>void logout()}>{pending?'로그아웃 중…':'로그아웃'}</button>
  {pending && <p id="entry-logout-status" role="status" aria-label="로그아웃 상태">로그아웃하는 중입니다…</p>}
  {error && <p role="alert">{error}</p>}
 </section>;
}
