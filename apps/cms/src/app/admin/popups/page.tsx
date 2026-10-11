import {headers} from 'next/headers';
import {PopupWorkspace} from '@/components/PopupWorkspace';
import {readOwnedCmsSessionToken} from '@/server/owned-cms-session-http';
import {ownedCmsPopupRuntime} from '@/server/owned-cms-popup-runtime';
import {CmsSessionError} from '@/application/cms-session-resolver';
import {CmsPopupServiceError} from '@/application/owned-cms-popup-service';
export const dynamic='force-dynamic';
export const metadata={title:'팝업 관리'};
function Login(){return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/><h1>팝업 관리</h1><p role="status">로그인이 필요합니다.</p><a className="button" href="/admin/login">CMS 계정으로 로그인</a></main>;}
function Unavailable(){return <main id="main" className="entry"><h1>팝업 관리</h1><p role="alert">팝업 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p><a href="/admin">콘텐츠 관리</a></main>;}
function Forbidden(){return <main id="main" className="entry"><h1>팝업 관리</h1><p role="alert">이 계정에는 팝업 조회 권한이 없습니다.</p><a href="/admin">콘텐츠 관리</a></main>;}
export default async function PopupPage(){
 const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin/popups',{headers:{cookie:(await headers()).get('cookie')??''}}));if(!token)return <Login/>;
 try{return <PopupWorkspace actorLabel="CMS 관리자" initialPage={await ownedCmsPopupRuntime.list(token)}/>;}
 catch(error){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')return <Login/>;if(error instanceof CmsPopupServiceError&&error.code==='FORBIDDEN')return <Forbidden/>;return <Unavailable/>;}
}
