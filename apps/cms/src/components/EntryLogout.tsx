'use client';
import {useContext,useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {AdminLogoutContext} from './admin-logout-context';
import {LOGOUT_ERROR,navigateAfterLogout,requestLogout} from '@/lib/logout-client';
/** No identity or cookie props: only the server logout command validates the session. */
export function EntryLogout({blocked=false,onBeforeLogout,onBusyChange,portalToHeader=true}:{blocked?:boolean;onBeforeLogout?:()=>boolean;onBusyChange?:(busy:boolean)=>void;portalToHeader?:boolean}={}){
 const header=useContext(AdminLogoutContext),target=portalToHeader?header?.target:null,register=header?.register;
 useLayoutEffect(()=>{if(target&&register)return register();},[target,register]);
 const callbacks=useRef({blocked,onBeforeLogout,onBusyChange});callbacks.current={blocked,onBeforeLogout,onBusyChange};
 const [pending,setPending]=useState(false),[confirmed,setConfirmed]=useState(false),[error,setError]=useState<string|null>(null),statusId=useId();
 const sending=useRef(false),mounted=useRef(false),active=useRef<AbortController|null>(null),generation=useRef(0);
 useLayoutEffect(()=>{mounted.current=true;generation.current++;sending.current=false;setPending(false);setConfirmed(false);return()=>{mounted.current=false;generation.current++;active.current?.abort();sending.current=false;callbacks.current.onBusyChange?.(false);};},[]);
 async function logout(){
  if(sending.current||callbacks.current.blocked||callbacks.current.onBeforeLogout?.()===false)return;
  const initiated=generation.current,controller=new AbortController();active.current=controller;sending.current=true;callbacks.current.onBusyChange?.(true);setPending(true);setError(null);let completed=false;
  try{
   await requestLogout(controller.signal);
   if(controller.signal.aborted || !mounted.current||generation.current!==initiated)return;
   // The native session is already destroyed. Navigation is a separate step;
   // retain a terminal receipt and fixed link if automatic navigation fails.
   completed=true;setConfirmed(true);setPending(false);navigateAfterLogout();
  }catch{if(!completed && !controller.signal.aborted && mounted.current&&generation.current===initiated)setError(LOGOUT_ERROR);}
  finally{if(!completed && mounted.current&&generation.current===initiated){sending.current=false;setPending(false);callbacks.current.onBusyChange?.(false);}if(active.current===controller)active.current=null;}
 }
 const controls=<section aria-label="현재 로그인 종료"><button type="button" className="button" disabled={pending||confirmed||blocked} aria-describedby={pending||confirmed?statusId:undefined} onClick={()=>void logout()}>{confirmed?'로그아웃 완료':pending?'로그아웃 중…':'로그아웃'}</button>
  {(pending||confirmed) && <p id={statusId} role="status" aria-label="로그아웃 상태">{confirmed?'로그아웃되었습니다. 로그인 화면으로 이동해 주세요.':'로그아웃하는 중입니다…'}</p>}
  {confirmed && <a className="button" href="/admin">로그인 화면으로 이동</a>}
  {error && <p role="alert">{error}</p>}
 </section>;
 return target?createPortal(controls,target):controls;
}
