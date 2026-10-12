'use client';
import {usePathname} from 'next/navigation';
import {useCallback,useMemo,useState} from 'react';
import {EntryLogout} from './EntryLogout';
import {AdminLogoutContext} from './admin-logout-context';

export type AdminNavItem={href:string;label:string};
const marks:Record<string,string>={'/admin':'01','/admin/dashboard':'02','/admin/content':'03','/admin/popups':'04','/admin/animals':'05','/admin/schedules':'06'};
export function AdminFrame({children,links,actor}:{children:React.ReactNode;links:AdminNavItem[];actor:string|null}){
 const pathname=usePathname();
 const [target,setTarget]=useState<HTMLDivElement|null>(null),[logoutOwners,setLogoutOwners]=useState(0);
 const register=useCallback(()=>{setLogoutOwners(n=>n+1);return()=>setLogoutOwners(n=>n-1);},[]);
 const logoutContext=useMemo(()=>({target,register}),[target,register]);
 if(pathname==='/admin/login'||!actor)return <div className="cms-login-screen">{children}</div>;
 const current=links.find(item=>item.href!=='/admin'&&(pathname.startsWith(item.href)||item.href==='/admin/content'&&pathname.startsWith('/admin/owned-drafts')))??links[0];
 return <AdminLogoutContext.Provider value={logoutContext}><div className="cms-frame">
  <aside className="cms-sidebar">
   <a className="cms-brand" href="/admin" aria-label="위액트 CMS 관리 홈"><img src="/brand/weact-logo.svg" width="149" height="81" alt="WEACT"/><span>CONTENT MANAGEMENT</span></a>
   <p className="cms-nav-label">워크스페이스</p>
   <nav aria-label="CMS 관리 메뉴">{links.map(item=>{const active=item.href==='/admin'?pathname==='/admin':(pathname.startsWith(item.href)||item.href==='/admin/content'&&pathname.startsWith('/admin/owned-drafts'));return <a key={item.href} href={item.href} aria-current={active?'page':undefined}><span className="cms-nav-mark" aria-hidden="true">{marks[item.href]??'＋'}</span>{item.label}<span className="cms-nav-arrow" aria-hidden="true">↗</span></a>})}</nav>
   <div className="cms-sidebar-footer"><span className="cms-status-dot"/> WEACT WORKSPACE<a href="/">홈페이지 보기 <span aria-hidden="true">↗</span></a></div>
  </aside>
  <div className="cms-canvas"><header className="cms-topbar"><div><span>위액트 CMS</span><span aria-hidden="true">/</span><strong>{current?.label??'콘텐츠 관리'}</strong></div><div className="cms-header-controls"><div className="cms-profile"><span className="cms-avatar" aria-hidden="true">W</span><span>{actor==='weact-demo-admin'?'데모 관리자':'CMS 관리자'}</span></div><div className="cms-header-logout" ref={setTarget}/>{logoutOwners===0&&<EntryLogout portalToHeader={false}/>}</div></header><div className="cms-page">{children}</div></div>
 </div></AdminLogoutContext.Provider>;
}
