'use client';
import {useEffect,useRef,useState} from 'react';
import {LOGOUT_ERROR,navigateAfterLogout,requestLogout} from '@/lib/logout-client';
/** No identity or cookie props: only the server logout command validates the session. */
export function EntryLogout(){
 const [pending,setPending]=useState(false),[error,setError]=useState<string|null>(null);
 const sending=useRef(false),mounted=useRef(false),active=useRef<AbortController|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;active.current?.abort();};},[]);
 async function logout(){
  if(sending.current)return;
  const controller=new AbortController();active.current=controller;sending.current=true;setPending(true);setError(null);let completed=false;
  try{
   await requestLogout(controller.signal);
   if(controller.signal.aborted || !mounted.current)return;
   completed=true;navigateAfterLogout();
  }catch{if(!controller.signal.aborted && mounted.current)setError(LOGOUT_ERROR);}
  finally{if(!completed && mounted.current){sending.current=false;setPending(false);}if(active.current===controller)active.current=null;}
 }
 return <section aria-label="현재 로그인 종료"><button type="button" className="button" disabled={pending} aria-describedby={pending?'entry-logout-status':undefined} onClick={()=>void logout()}>{pending?'로그아웃 중…':'로그아웃'}</button>
  {pending && <p id="entry-logout-status" role="status" aria-label="로그아웃 상태">로그아웃하는 중입니다…</p>}
  {error && <p role="alert">{error}</p>}
 </section>;
}
