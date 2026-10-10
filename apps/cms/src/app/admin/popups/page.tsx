import {headers} from 'next/headers';
import {PopupWorkspace} from '@/components/PopupWorkspace';
import {EntryLogout} from '@/components/EntryLogout';
import {PopupSource} from '@/server/popup-source';
import {loadConfig} from '@/server/config';
import {loginLocation} from '@/server/login-location';
import {selectSourceCookie} from '@/server/source-session';
import {CmsSourceError} from '@/server/wordpress-source';
export const dynamic='force-dynamic';
export default async function PopupPage(){
 let loginUrl='https://weact-new.devfor.link/wp-login.php',hasSourceCookie=false;
 try{
  const rawCookie=(await headers()).get('cookie');hasSourceCookie=selectSourceCookie(rawCookie)!==null;
  const config=loadConfig();loginUrl=loginLocation(config.sourceOrigin,config.publicOrigin);
  const source=new PopupSource(config.sourceOrigin),{session,actorLabel}=await source.authenticate(rawCookie);
  const initialPage=await source.list(session);
  return <PopupWorkspace actorLabel={actorLabel} initialPage={initialPage}/>;
 }catch(error){
  const message=error instanceof CmsSourceError && error.status===401?'로그인이 필요합니다.':error instanceof CmsSourceError && error.status===403?'팝업 관리 권한이 없습니다.':'팝업 관리 연결을 확인해 주세요.';
  return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/>
   <h1>팝업 관리</h1><p role="status">{message}</p><a className="button" href={loginUrl}>관리자 계정으로 로그인</a><p><a href="/admin/dashboard">대시보드</a></p>{hasSourceCookie && <EntryLogout/>}
  </main>;
 }
}
