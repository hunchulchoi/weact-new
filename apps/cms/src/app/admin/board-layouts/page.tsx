import {headers} from 'next/headers';
import {AuthenticatedBoardLayouts} from '@/components/AuthenticatedBoardLayouts';
import {readOwnedCmsSessionToken} from '@/server/owned-cms-session-http';
import {ownedBoardLayoutRuntime} from '@/server/owned-board-layout-runtime';
import {CmsSessionError} from '@/application/cms-session-resolver';
import {BoardLayoutServiceError} from '@/application/owned-board-layout-service';
export const dynamic='force-dynamic';
export const metadata={title:'활동 소식 표시형 관리'};
function Entry({message,login=false}:{message:string;login?:boolean}){return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/><h1>활동 소식 표시형 관리</h1><p role={login?'status':'alert'}>{message}</p><p><a className="button" href={login?'/admin/login':'/admin'}>{login?'CMS 계정으로 로그인':'관리 메뉴로 돌아가기'}</a></p></main>}
export default async function BoardLayoutPage(){const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin/board-layouts',{headers:{cookie:(await headers()).get('cookie')??''}}));if(!token)return <Entry message="로그인이 필요합니다." login/>;try{return <main id="main" className="admin-tools"><h1>활동 소식 표시형 관리</h1><p><a href="/admin">관리 메뉴</a></p><AuthenticatedBoardLayouts initialPage={await ownedBoardLayoutRuntime.list(token)}/></main>;}catch(error){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')return <Entry message="로그인이 필요합니다." login/>;if(error instanceof BoardLayoutServiceError&&error.code==='FORBIDDEN')return <Entry message="활동 소식 표시형 설정을 볼 권한이 없습니다."/>;return <Entry message="활동 소식 표시형 설정을 불러오지 못했습니다. 다시 확인해 주세요."/>;}}
