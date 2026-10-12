'use client';
import {useEffect,useId,useRef,useState} from 'react';
import type {KeyboardEvent} from 'react';
import {usePathname} from 'next/navigation';
import {PublicSiteSearch} from './PublicSiteSearch';
import './public-site-header.css';
const MENUS=[
 {id:'about',label:'위액트 소개',href:'/?view=about'},
 {id:'adopt',label:'입양하기',href:'/?view=adopt'},
 {id:'stories',label:'우리의 활동',href:'/?view=stories'},
 {id:'schedules',label:'행사 일정',href:'/public/schedules'},
 {id:'volunteer',label:'함께하기',href:'/?view=volunteer'},
 {id:'donate',label:'후원하기',href:'/?view=donate'},
] as const;
export type PublicSiteSection=typeof MENUS[number]['id'];
/** Initial SSR keeps native links visible; only the hydrated mobile menu collapses. */
export function PublicSiteHeader({active,pilotNavigation=false}:{active?:PublicSiteSection;pilotNavigation?:boolean}){
 const pathname=usePathname();
 const inferred:PublicSiteSection|undefined=pathname==='/public/animals'||/^\/public\/animals\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(pathname??'')?'adopt':pathname==='/public/stories'||/^\/public\/content\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(pathname??'')?'stories':pathname==='/public/schedules'?'schedules':pathname==='/public/pages/about'?'about':pathname==='/public/pages/volunteer'?'volunteer':pathname==='/public/pages/donate'?'donate':pathname==='/public/pages/stories'?'stories':undefined;
 const current=active??inferred;
 const [mobile,setMobile]=useState(false),[open,setOpen]=useState(false);
 const id=useId(),toggle=useRef<HTMLButtonElement|null>(null),nav=useRef<HTMLElement|null>(null),focusFirst=useRef(false);
 useEffect(()=>{
  if(typeof window.matchMedia!=='function')return;
  const query=window.matchMedia('(max-width: 500px)');
  setMobile(query.matches);
  const change=(event:MediaQueryListEvent)=>{focusFirst.current=false;setMobile(event.matches);setOpen(false);};
  query.addEventListener('change',change);
  return()=>query.removeEventListener('change',change);
 },[]);
 useEffect(()=>{if(open&&focusFirst.current){focusFirst.current=false;nav.current?.querySelector<HTMLAnchorElement>('a')?.focus();}},[open]);
 useEffect(()=>{
  // A resize must not leave keyboard focus inside newly hidden navigation or its toggle.
  if(mobile&&!open&&nav.current?.contains(document.activeElement))toggle.current?.focus();
  else if(!mobile&&document.activeElement===toggle.current)nav.current?.querySelector<HTMLAnchorElement>('a')?.focus();
 },[mobile,open]);
 const close=()=>{focusFirst.current=false;setOpen(false);toggle.current?.focus();};
 function keyboard(event:KeyboardEvent<HTMLElement>){if(mobile&&open&&event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();event.stopPropagation();close();}}
 return <header className="public-site-header" onKeyDown={keyboard}>
  <div className="public-site-header__inner">
   <a className="public-site-header__brand" href="/" aria-label="WEACT 홈"><img src="/brand/weact-logo.svg" alt="WEACT" width={149} height={81}/></a>
   <button ref={toggle} type="button" className="public-site-header__toggle" hidden={!mobile} aria-expanded={open} aria-controls={'public-site-nav-'+id} onClick={()=>{if(open)close();else setOpen(true);}} onKeyDown={event=>{if(mobile&&event.key==='ArrowDown'){event.preventDefault();if(open)nav.current?.querySelector<HTMLAnchorElement>('a')?.focus();else{focusFirst.current=true;setOpen(true);}}}}>{open?'메뉴 닫기':'메뉴 열기'}<span aria-hidden="true">{open?'−':'+'}</span></button>
   <nav ref={nav} id={'public-site-nav-'+id} className="public-site-header__nav" aria-label="주 메뉴" hidden={mobile&&!open}>
    {MENUS.map(item=><a key={item.id} href={pilotNavigation?(item.id==='adopt'?'/public/animals':item.id==='stories'?'/public/stories':item.href.startsWith('/public/')?item.href:'/public/pages/'+item.id):item.href} aria-current={current===item.id?'page':undefined} className={item.id==='donate'?'public-site-header__donate':undefined} onClick={()=>{focusFirst.current=false;setOpen(false);}}>{item.label}</a>)}
   </nav>
   <PublicSiteSearch resultsPath={pilotNavigation?'/public/search':'/'} pilotLinks={pilotNavigation}/>
  </div>
 </header>;
}
