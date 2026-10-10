import {headers} from 'next/headers';
import {AnimalWorkspace} from '@/components/AnimalWorkspace';
import {EntryLogout} from '@/components/EntryLogout';
import {AnimalSource} from '@/server/animal-source';
import {loadConfig} from '@/server/config';
import {loginLocation} from '@/server/login-location';
import {selectSourceCookie} from '@/server/source-session';
import {CmsSourceError} from '@/server/wordpress-source';
import type {AdminQuery} from '@/server/admin-navigation';
import {animalGridNavigation} from '@/server/animal-grid-navigation';
export const dynamic='force-dynamic';
export default async function AnimalPage({searchParams}:{searchParams?:Promise<AdminQuery>}={}){
 let loginUrl='https://weact-new.devfor.link/wp-login.php';
 let hasSourceCookie=false;
 try{
  const rawCookie=(await headers()).get('cookie');
  hasSourceCookie=selectSourceCookie(rawCookie)!==null;
  const config=loadConfig();
  loginUrl=loginLocation(config.sourceOrigin,config.publicOrigin);
  const source=new AnimalSource(config.sourceOrigin);
  const {session,actorLabel}=await source.authenticate(rawCookie);
  const query=searchParams?await searchParams:{};
  const {filters:initialFilters,id}=animalGridNavigation(query);
  const initialPage=await source.list(session,initialFilters);
  const initialDetail=id?await source.detail(session,id):null;
  return <AnimalWorkspace actorLabel={actorLabel} initialPage={initialPage} {...(Object.keys(query).length?{initialFilters}:{})} {...(initialDetail?{initialDetail}:{})}/>;
 }catch(error){
  const message=error instanceof CmsSourceError && error.status===401?'로그인이 필요합니다.':error instanceof CmsSourceError && error.status===403?'개체 자료를 열람할 권한이 없습니다.':'개체 자료 연결을 확인해 주세요.';
  return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/><h1>개체관리</h1><p role="status">{message}</p><p>기존 위액트 관리자 계정으로 로그인해 개체 자료를 확인합니다.</p><a className="button" href={loginUrl}>관리자 계정으로 로그인</a><p><a href="/admin">콘텐츠 관리</a></p>{hasSourceCookie && <EntryLogout/>}</main>;
 }
}
