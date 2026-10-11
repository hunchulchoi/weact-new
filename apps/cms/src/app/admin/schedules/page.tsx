import {headers} from 'next/headers';
import {ScheduleWorkspace} from '@/components/ScheduleWorkspace';
import {readOwnedCmsSessionToken} from '@/server/owned-cms-session-http';
import {ownedCmsScheduleRuntime} from '@/server/owned-cms-schedule-runtime';
import {CmsSessionError} from '@/application/cms-session-resolver';
import {CmsScheduleServiceError} from '@/application/owned-cms-schedule-service';
export const dynamic='force-dynamic';
export const metadata={title:'일정 관리'};
function Login(){return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/><h1>일정 관리</h1><p role="status">로그인이 필요합니다.</p><a className="button" href="/admin/login">CMS 계정으로 로그인</a></main>;}
function Forbidden(){return <main id="main" className="entry"><h1>일정 관리</h1><p role="alert">이 계정에는 일정 조회 권한이 없습니다.</p><a href="/admin">콘텐츠 관리</a></main>;}
function Unavailable(){return <main id="main" className="entry"><h1>일정 관리</h1><p role="alert">일정 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p><a href="/admin">콘텐츠 관리</a></main>;}
export default async function SchedulePage(){
 const token=readOwnedCmsSessionToken(new Request('https://weact.invalid/admin/schedules',{headers:{cookie:(await headers()).get('cookie')??''}}));if(!token)return <Login/>;
 try{return <ScheduleWorkspace actorLabel="CMS 담당자" initialPage={await ownedCmsScheduleRuntime.list(token)}/>;}
 catch(error){if(error instanceof CmsSessionError&&error.code==='AUTH_REQUIRED')return <Login/>;if(error instanceof CmsScheduleServiceError&&error.code==='FORBIDDEN')return <Forbidden/>;return <Unavailable/>;}
}
