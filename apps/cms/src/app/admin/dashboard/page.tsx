import {headers} from 'next/headers';
import {DashboardWorkspace} from '@/components/DashboardWorkspace';
import {EntryLogout} from '@/components/EntryLogout';
import {CmsDashboardSource} from '@/server/dashboard-source';
import {loadConfig} from '@/server/config';
import {loginLocation} from '@/server/login-location';
import {selectSourceCookie} from '@/server/source-session';
import {CmsSourceError} from '@/server/wordpress-source';
import {dashboardSelection} from '@/server/dashboard-selection';
import type {AdminQuery} from '@/server/admin-navigation';
export const dynamic='force-dynamic';
export default async function DashboardPage({searchParams}: {searchParams?:Promise<AdminQuery>}={}){
 let loginUrl='https://weact-new.devfor.link/wp-login.php',hasSourceCookie=false;
 try{
  const rawCookie=(await headers()).get('cookie');
  hasSourceCookie=selectSourceCookie(rawCookie)!==null;
  const mode=dashboardSelection(searchParams?await searchParams:{});
  const config=loadConfig();loginUrl=loginLocation(config.sourceOrigin,config.publicOrigin);
  const initialDashboard=await new CmsDashboardSource(config.sourceOrigin).load(rawCookie,mode);
  return <DashboardWorkspace initialDashboard={initialDashboard}/>;
 }catch(error){
  const message=error instanceof CmsSourceError && [400,401,403].includes(error.status)?error.message:'대시보드 연결을 확인해 주세요.';
  return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/>
   <h1>관리자 대시보드</h1><p role="status">{message}</p><a className="button" href={loginUrl}>관리자 계정으로 로그인</a><p><a href="/admin">콘텐츠 관리</a></p>{hasSourceCookie && <EntryLogout/>}
  </main>;
 }
}
