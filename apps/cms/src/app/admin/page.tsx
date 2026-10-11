import { loginLocation } from '@/server/login-location';
import { headers } from 'next/headers';
import { loadConfig } from '@/server/config';
import { CmsSourceError, WordPressSource } from '@/server/wordpress-source';
import { AuthenticatedWorkspace } from '@/components/authenticated-workspace';
import { EntryLogout } from '@/components/EntryLogout';
import { selectSourceCookie } from '@/server/source-session';
import { AnimalSource } from '@/server/animal-source';
import type {AdminQuery} from '@/server/admin-navigation';
import {contentGridNavigation} from '@/server/grid-navigation';
import {PopupSource} from '@/server/popup-source';
import {ScheduleSource} from '@/server/schedule-source';
import {ClientAccountsSource} from '@/server/client-accounts-source';
import {ClientPermissionsSource} from '@/server/client-permissions-source';
import {BoardLayoutSource} from '@/server/board-layout-source';
import {isFixedPageResource,fixedPageCandidate,fixedPageDocument,FIXED_PAGE_AMBIGUOUS} from '@/lib/fixed-page-entry';
import {DEFAULT_CMS_FILTERS} from '@/contracts/cms-grid-navigation';
export const dynamic = 'force-dynamic';
export default async function AdminPage({searchParams}:{searchParams?:Promise<AdminQuery>}={}) {
  let loginUrl='https://weact-new.devfor.link/wp-login.php';
  let hasSourceCookie=false;
  let animalsAvailable=false;
  let popupsAvailable=false;
  let schedulesAvailable=false;
  let accountsAvailable=false;
  let permissionsAvailable=false;
  let boardLayoutsAvailable=false;
  try {
    const rawCookie=(await headers()).get('cookie');
    hasSourceCookie=selectSourceCookie(rawCookie)!==null;
    const config=loadConfig();
    loginUrl=loginLocation(config.sourceOrigin,config.publicOrigin);
    const source=new WordPressSource(config.sourceOrigin);
    const [identity,animalIdentity,popupIdentity,scheduleIdentity,accountsIdentity,permissionsIdentity,boardLayoutsIdentity]=await Promise.allSettled([
      source.authenticate(rawCookie),
      hasSourceCookie?new AnimalSource(config.sourceOrigin).authenticate(rawCookie):Promise.reject(null),
      hasSourceCookie?new PopupSource(config.sourceOrigin).authenticate(rawCookie):Promise.reject(null),
      hasSourceCookie?new ScheduleSource(config.sourceOrigin).authenticate(rawCookie):Promise.reject(null),
      hasSourceCookie?new ClientAccountsSource(config.sourceOrigin).load(rawCookie):Promise.reject(null),
      hasSourceCookie?new ClientPermissionsSource(config.sourceOrigin).load(rawCookie):Promise.reject(null),
      hasSourceCookie?new BoardLayoutSource(config.sourceOrigin).read(rawCookie):Promise.reject(null),
    ]);
    animalsAvailable=animalIdentity.status==='fulfilled';
    popupsAvailable=popupIdentity.status==='fulfilled';
    schedulesAvailable=scheduleIdentity.status==='fulfilled';
    accountsAvailable=accountsIdentity.status==='fulfilled';
    permissionsAvailable=permissionsIdentity.status==='fulfilled';
    boardLayoutsAvailable=boardLayoutsIdentity.status==='fulfilled';
    const actorIds=[
      ...(identity.status==='fulfilled'?[identity.value.actorId]:[]),
      ...(animalIdentity.status==='fulfilled'?[animalIdentity.value.session.actorId]:[]),
      ...(popupIdentity.status==='fulfilled'?[popupIdentity.value.session.actorId]:[]),
      ...(scheduleIdentity.status==='fulfilled'?[scheduleIdentity.value.session.actorId]:[]),
      ...(accountsIdentity.status==='fulfilled'?[accountsIdentity.value.actor.id]:[]),
      ...(permissionsIdentity.status==='fulfilled'?[permissionsIdentity.value.actor.id]:[]),
      ...(boardLayoutsIdentity.status==='fulfilled'?[boardLayoutsIdentity.value.actor.id]:[]),
    ];
    if(new Set(actorIds).size>1){animalsAvailable=false;popupsAvailable=false;schedulesAvailable=false;accountsAvailable=false;permissionsAvailable=false;boardLayoutsAvailable=false;throw new CmsSourceError('SOURCE_UNAVAILABLE',503);}
    if(identity.status==='rejected')throw identity.reason;
    const session=identity.value;
    if([popupIdentity,scheduleIdentity].some(value=>value.status==='fulfilled' && value.value.session.actorId!==session.actorId)){animalsAvailable=false;popupsAvailable=false;schedulesAvailable=false;accountsAvailable=false;permissionsAvailable=false;boardLayoutsAvailable=false;throw new CmsSourceError('SOURCE_UNAVAILABLE',503);}
    let workspace=await source.workspace(session);
    const navigation=contentGridNavigation(searchParams?await searchParams:{});
    const resource=navigation.resource?workspace.resources.find(r=>r.id===navigation.resource && r.operations.view):workspace.resources.find(r=>r.id==='stories.rescue')??workspace.resources[0];
    if(navigation.resource && !resource)throw new CmsSourceError('FORBIDDEN',403);
    let initialDocument=navigation.id && resource && !isFixedPageResource(resource)?await source.detail(session,resource.id,navigation.id):null;
    const initialPage=resource && !initialDocument && !navigation.id?await source.items(session,isFixedPageResource(resource)?{resource:resource.id,page:1,perPage:20,...DEFAULT_CMS_FILTERS}:{resource:resource.id,page:navigation.page,perPage:20,...navigation.filters}):null;
    if(resource&&isFixedPageResource(resource)){
      let id=navigation.id;
      if(!id&&initialPage){try{id=fixedPageCandidate(initialPage,resource.id);}catch(error){if(!(error instanceof Error)||error.message!==FIXED_PAGE_AMBIGUOUS)throw error;}}
      const freshSession=await source.authenticate(rawCookie);
      if(freshSession.actorId!==session.actorId)throw new CmsSourceError('FORBIDDEN',403);
      const freshWorkspace=await source.workspace(freshSession);
      const freshResource=freshWorkspace.resources.find(row=>row.id===resource.id&&row.operations.view);
      if(freshWorkspace.actor.id!==session.actorId||!freshResource||!isFixedPageResource(freshResource))throw new CmsSourceError('FORBIDDEN',403);
      if(id){
        initialDocument=fixedPageDocument(await source.detail(freshSession,resource.id,id),freshResource,id);
        const finalSession=await source.authenticate(rawCookie);
        if(finalSession.actorId!==session.actorId)throw new CmsSourceError('FORBIDDEN',403);
      }
      workspace=freshWorkspace;
    }
    return <><nav aria-label="관리 업무"><a className="button" href="/admin/dashboard">대시보드</a>{animalsAvailable && <a className="button" href="/admin/animals">개체관리</a>}{popupsAvailable && <a className="button" href="/admin/popups">팝업 관리</a>}{schedulesAvailable && <a className="button" href="/admin/schedules">일정 관리</a>}{boardLayoutsAvailable && <a className="button" href="/admin/board-layouts">게시판 표시 설정</a>}{permissionsAvailable && <a className="button" href="/admin/client-permissions">메뉴 권한</a>}{accountsAvailable && <a className="button" href="/admin/client-accounts">클라이언트 계정</a>}</nav><AuthenticatedWorkspace actorLabel={workspace.actor.label} resources={workspace.resources} initialResourceId={resource?.id??null} initialPage={initialPage} initialFilters={navigation.filters} initialPageNumber={navigation.page} {...(initialDocument?{initialDocument}:{})}/></>;
  } catch(error) {
    const message=error instanceof CmsSourceError?error.message:'기존 자료 연결을 확인해 주세요.';
    return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/>
      <h1>관리자 로그인</h1><p role="status">{message}</p><p>기존 위액트 관리자 계정으로 로그인해 업무를 시작합니다.</p>
      <a className="button" href={loginUrl}>관리자 계정으로 로그인</a>
      {animalsAvailable && <p><a className="button" href="/admin/animals">개체관리</a></p>}
      {popupsAvailable && <p><a className="button" href="/admin/popups">팝업 관리</a></p>}
      {schedulesAvailable && <p><a className="button" href="/admin/schedules">일정 관리</a></p>}
      {boardLayoutsAvailable && <p><a className="button" href="/admin/board-layouts">게시판 표시 설정</a></p>}
      {permissionsAvailable && <p><a className="button" href="/admin/client-permissions">메뉴 권한</a></p>}
      {accountsAvailable && <p><a className="button" href="/admin/client-accounts">클라이언트 계정</a></p>}
      {hasSourceCookie && <EntryLogout/>}
    </main>;
  }
}
