import 'server-only';
import {headers} from 'next/headers';
import {ClientAccountsSource} from './client-accounts-source';
import {ClientPermissionsSource} from './client-permissions-source';
import {loadConfig} from './config';
import {loginLocation} from './login-location';
import {selectSourceCookie} from './source-session';
import {CmsSourceError} from './wordpress-source';
import {AuthenticatedClientPermissions} from '@/components/AuthenticatedClientPermissions';
import {AuthenticatedClientAccounts} from '@/components/AuthenticatedClientAccounts';
import {EntryLogout} from '@/components/EntryLogout';
import type {AdminQuery} from './admin-navigation';
export async function clientManagementEntry(mode:'permissions'|'accounts',searchParams?:Promise<AdminQuery>){
 const title=mode==='permissions'?'메뉴 권한':'클라이언트 계정';let loginUrl='https://weact-new.devfor.link/wp-login.php',hasCookie=false;
 try{
  const rawCookie=(await headers()).get('cookie');hasCookie=selectSourceCookie(rawCookie)!==null;
  if(searchParams&&Object.keys(await searchParams).length)throw new CmsSourceError('INVALID_REQUEST',400);
  const config=loadConfig();loginUrl=loginLocation(config.sourceOrigin,config.publicOrigin);
  const page=mode==='permissions'?await new ClientPermissionsSource(config.sourceOrigin).load(rawCookie):await new ClientAccountsSource(config.sourceOrigin).load(rawCookie);
  if(mode==='permissions')return <>
   <AuthenticatedClientPermissions initialPage={page as Awaited<ReturnType<ClientPermissionsSource['load']>>} writesEnabled={config.writesEnabled===true}/>
   <section className="entry" aria-label="권한 관리 도구"><nav aria-label="관리 업무"><a href="/admin">콘텐츠 관리</a> <a href="/admin/dashboard">대시보드</a> <a href="/admin/client-permissions">최신 설정 다시 확인</a></nav><EntryLogout/></section>
  </>;
  return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/><h1>{title}</h1>
   <nav aria-label="관리 업무"><a href="/admin">콘텐츠 관리</a> <a href="/admin/dashboard">대시보드</a> <a href={'/admin/client-'+mode}>최신 설정 다시 확인</a></nav>
   <AuthenticatedClientAccounts initialPage={page as Awaited<ReturnType<ClientAccountsSource['load']>>} writesEnabled={config.writesEnabled===true}/>
   <EntryLogout/>
  </main>;
 }catch(error){
  const message=error instanceof CmsSourceError&&error.status===401?'로그인이 필요합니다.':error instanceof CmsSourceError&&error.status===403?
   (mode==='permissions'?'메뉴 권한을 열람할 개발자 권한이 없습니다.':'클라이언트 계정을 열람할 권한이 없습니다.'):error instanceof CmsSourceError&&error.status===400?error.message:title+' 연결을 확인해 주세요.';
  return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/><h1>{title}</h1><p role="status">{message}</p>
   <a className="button" href={loginUrl}>관리자 계정으로 로그인</a><p><a href="/admin">콘텐츠 관리</a></p>{hasCookie&&<EntryLogout/>}
  </main>;
 }
}
