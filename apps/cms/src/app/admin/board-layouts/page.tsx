import {headers} from 'next/headers';
import {AuthenticatedBoardLayouts} from '@/components/AuthenticatedBoardLayouts';
import {EntryLogout} from '@/components/EntryLogout';
import {boardLayoutsValue} from '@/contracts/board-layouts';
import {BoardLayoutSource} from '@/server/board-layout-source';
import {loadConfig} from '@/server/config';
import {loginLocation} from '@/server/login-location';
import {selectSourceCookie} from '@/server/source-session';
import {CmsSourceError} from '@/server/wordpress-source';

export const dynamic='force-dynamic';
export default async function BoardLayoutPage({searchParams}:{searchParams?:Promise<Record<string,string|string[]|undefined>>}={}){
 let loginUrl='https://weact-new.devfor.link/wp-login.php',hasSourceCookie=false;
 let initialPage;
 let message:string|null=null;
 try{
  const query=await searchParams??{};
  if(Reflect.ownKeys(query).length!==0)throw new Error();
  const cookie=(await headers()).get('cookie');hasSourceCookie=selectSourceCookie(cookie)!==null;
  const config=loadConfig();loginUrl=loginLocation(config.sourceOrigin,config.publicOrigin);
  if(!hasSourceCookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  initialPage=boardLayoutsValue(await new BoardLayoutSource(config.sourceOrigin).read(cookie));
 }catch(error){
  message=error instanceof CmsSourceError&&error.status===401?'로그인이 필요합니다.':error instanceof CmsSourceError&&error.status===403?'게시판 표시형 설정을 열람할 권한이 없습니다.':'게시판 표시형 설정을 불러오지 못했습니다. 다시 확인해 주세요.';
 }
 return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/>
  <h1>활동 소식 표시형 관리</h1><p><a href="/admin/dashboard">대시보드</a></p>
  {initialPage?<AuthenticatedBoardLayouts initialPage={initialPage}/>:<><p role="status">{message}</p><a className="button" href={loginUrl}>관리자 계정으로 로그인</a></>}
  {hasSourceCookie&&<EntryLogout/>}
 </main>;
}
