'use client';
import {useEffect,useRef,useState} from 'react';
import type {PublicPopup} from '@/infrastructure/postgres-public-popup-reader';
import {PopupRichBody} from './PopupRichBody';

const STORAGE_KEY='weact:public-popup-dismissed';
function seoulDate(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const part=(type:Intl.DateTimeFormatPartTypes)=>parts.find(item=>item.type===type)?.value??'';
 return `${part('year')}-${part('month')}-${part('day')}`;
}
function todayDismissed():Set<string>{
 try{const value=JSON.parse(localStorage.getItem(STORAGE_KEY)??'null') as {date?:unknown;ids?:unknown}|null;return value?.date===seoulDate()&&Array.isArray(value.ids)?new Set(value.ids.filter((id):id is string=>typeof id==='string')):new Set();}catch{return new Set();}
}
function saveTodayDismissed(ids:Set<string>){try{localStorage.setItem(STORAGE_KEY,JSON.stringify({date:seoulDate(),ids:[...ids]}));}catch{/* Storage can be disabled; dismissal still lasts for this page session. */}}

export function PublicPopupDialog({popups}:{popups:PublicPopup[]}){
 const [ready,setReady]=useState(false),[todayHidden,setTodayHidden]=useState<Set<string>>(()=>new Set()),[sessionHidden,setSessionHidden]=useState<Set<string>>(()=>new Set());
 const closeRef=useRef<HTMLButtonElement>(null);
 const visible=ready?popups.find(popup=>!todayHidden.has(popup.id)&&!sessionHidden.has(popup.id)):undefined;
 useEffect(()=>{setTodayHidden(todayDismissed());setReady(true);},[]);
 useEffect(()=>{if(visible)closeRef.current?.focus();},[visible?.id]);
 useEffect(()=>{if(!visible)return;const onKeyDown=(event:KeyboardEvent)=>{if(event.key==='Escape')setSessionHidden(previous=>new Set(previous).add(visible.id));};window.addEventListener('keydown',onKeyDown);return()=>window.removeEventListener('keydown',onKeyDown);},[visible?.id]);
 if(!visible)return null;
 const hideForToday=()=>{const next=new Set(todayHidden).add(visible.id);setTodayHidden(next);saveTodayDismissed(next);};
 const hideForSession=()=>setSessionHidden(previous=>new Set(previous).add(visible.id));
 return <div className="public-popup-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)hideForSession();}}>
  <section className="public-popup" role="dialog" aria-modal="true" aria-labelledby="public-popup-title" aria-describedby="public-popup-message">
   <button className="public-popup__close" ref={closeRef} type="button" onClick={hideForSession} aria-label="팝업 닫기">×</button>
   {visible.imageUrl!==null&&<div className="public-popup__media"><img src={visible.imageUrl||'/brand/weact-share.png'} alt="" className="public-popup__image"/></div>}
   <p className="public-popup__eyebrow">WEACT NOTICE</p>
   <h2 id="public-popup-title">{visible.title}</h2>
   {visible.bodyHtml?<div id="public-popup-message"><PopupRichBody html={visible.bodyHtml}/></div>:<p className="public-popup__message" id="public-popup-message">{visible.message}</p>}
   {visible.buttonLabel&&visible.buttonUrl&&<a className="public-popup__link" href={visible.buttonUrl} target={visible.buttonUrl.startsWith('http')?'_blank':undefined} rel={visible.buttonUrl.startsWith('http')?'noopener noreferrer':undefined}>{visible.buttonLabel}<span aria-hidden="true">↗</span></a>}
   <div className="public-popup__actions"><button type="button" onClick={hideForToday}>오늘 하루 보지 않기</button><button type="button" onClick={hideForSession}>닫기</button></div>
  </section>
 </div>;
}
