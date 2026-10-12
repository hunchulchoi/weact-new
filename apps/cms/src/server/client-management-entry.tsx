import 'server-only';
import {headers} from 'next/headers';
import {clientAccountsValue} from '@/contracts/client-account-values';
import {clientPermissionsValue} from '@/contracts/client-permission-values';
import type {CmsAdminQuery} from './cms-admin-query';
import {CmsSessionError} from '@/application/cms-session-resolver';
import {ClientManagementRepositoryError} from '@/infrastructure/postgres-client-management-repository';
import {AuthenticatedClientAccounts} from '@/components/AuthenticatedClientAccounts';
import {AuthenticatedClientPermissions} from '@/components/AuthenticatedClientPermissions';
import {EntryLogout} from '@/components/EntryLogout';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {ownedCmsSessionRuntime} from './owned-cms-session-runtime';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';
import {clientManagementWritesEnabled} from './client-management-write-gate';

export async function clientManagementEntry(mode:'permissions'|'accounts'='accounts',searchParams?:Promise<CmsAdminQuery>){
 const title=mode==='permissions'?'메뉴 권한':'클라이언트 계정',rawCookie=(await headers()).get('cookie');
 const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin',{headers:{cookie:rawCookie??''}}));
 if(searchParams&&Object.keys(await searchParams).length)return <main id="main" className="entry"><h1>{title}</h1><p role="status">요청 주소를 확인해 주세요.</p></main>;
 if(!token)return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/><h1>{title}</h1><p role="status">로그인이 필요합니다.</p><a className="button" href="/admin/login">CMS 계정으로 로그인</a><p><a href="/admin">콘텐츠 관리</a></p></main>;
 try{
  const proof=await ownedCmsSessionRuntime.resolve(token),page=await cmsPostgresRuntime().clientManagement.read(mode,proof.actorId);
  const writesEnabled=clientManagementWritesEnabled();
  if(mode==='accounts')return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/><h1>{title}</h1><nav aria-label="관리 업무"><a href="/admin">콘텐츠 관리</a> <a href="/admin/client-permissions">메뉴 권한</a></nav><AuthenticatedClientAccounts initialPage={clientAccountsValue(page,Number(proof.actorId))} writesEnabled={writesEnabled}/><EntryLogout/></main>;
  return <><section className="entry" aria-label={title}><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/><h1>{title}</h1><nav aria-label="관리 업무"><a href="/admin">콘텐츠 관리</a> <a href="/admin/client-accounts">클라이언트 계정</a></nav></section><AuthenticatedClientPermissions initialPage={clientPermissionsValue(page,Number(proof.actorId))} writesEnabled={writesEnabled}/><EntryLogout/></>;
 }catch(error){
  const message=error instanceof CmsSessionError&&error.status===401?'로그인이 필요합니다.':error instanceof ClientManagementRepositoryError&&error.code==='FORBIDDEN'?'이 계정은 해당 관리 자료를 열람할 권한이 없습니다.':title+' 자료를 불러오지 못했습니다.';
  return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/><h1>{title}</h1><p role="status">{message}</p><a className="button" href="/admin/login">CMS 계정으로 로그인</a><p><a href="/admin">콘텐츠 관리</a></p><EntryLogout/></main>;
 }
}
