import {headers} from 'next/headers';
import {AdminFrame,type AdminNavItem} from '@/components/AdminFrame';
import {readOwnedCmsSessionToken} from '@/server/owned-cms-session-http';
import {ownedCmsSessionRuntime} from '@/server/owned-cms-session-runtime';
import {cmsPostgresRuntime} from '@/server/cms-postgres-runtime';
import './admin-design.css';

export default async function AdminLayout({children}:{children:React.ReactNode}){
 const cookie=(await headers()).get('cookie')??'';
 const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin',{headers:{cookie}}));
 let actor:string|null=null;
 const links:AdminNavItem[]=[{href:'/admin',label:'관리 홈'},{href:'/admin/dashboard',label:'대시보드'},{href:'/admin/owned-drafts',label:'활동 소식'}];
 if(token){try{
  const session=await ownedCmsSessionRuntime.resolve(token);actor=session.actorId;
  const access=cmsPostgresRuntime().access;
  for(const [resource,href,label] of [['popups','/admin/popups','팝업 관리'],['animals','/admin/animals','개체관리'],['schedules','/admin/schedules','일정 관리']] as const){
   try{const grant=await access.resolve(actor,resource);if(grant?.actorId===actor&&grant.resource===resource&&grant.view)links.push({href,label});}catch{/* Keep unrelated navigation available when a feature is unavailable. */}
  }
 }catch{/* Individual pages handle expired sessions. */}}
 return <AdminFrame links={links} actor={actor}>{children}</AdminFrame>;
}
