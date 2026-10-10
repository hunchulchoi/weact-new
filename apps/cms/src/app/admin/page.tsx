import { loginLocation } from '@/server/login-location';
import { headers } from 'next/headers';
import { loadConfig } from '@/server/config';
import { CmsSourceError, WordPressSource } from '@/server/wordpress-source';
import { AuthenticatedWorkspace } from '@/components/authenticated-workspace';
import { EntryLogout } from '@/components/EntryLogout';
import { selectSourceCookie } from '@/server/source-session';
import { AnimalSource } from '@/server/animal-source';
export const dynamic = 'force-dynamic';
export default async function AdminPage() {
  let loginUrl='https://weact-new.devfor.link/wp-login.php';
  let hasSourceCookie=false;
  let animalsAvailable=false;
  try {
    const rawCookie=(await headers()).get('cookie');
    hasSourceCookie=selectSourceCookie(rawCookie)!==null;
    const config=loadConfig();
    loginUrl=loginLocation(config.sourceOrigin,config.publicOrigin);
    const source=new WordPressSource(config.sourceOrigin);
    const [identity,animalIdentity]=await Promise.allSettled([
      source.authenticate(rawCookie),
      hasSourceCookie?new AnimalSource(config.sourceOrigin).authenticate(rawCookie):Promise.reject(null),
    ]);
    animalsAvailable=animalIdentity.status==='fulfilled';
    if(identity.status==='rejected')throw identity.reason;
    const session=identity.value;
    const workspace=await source.workspace(session);
    const resource=workspace.resources.find(r=>r.id==='stories.rescue')??workspace.resources[0];
    const initialPage=resource?await source.items(session,{resource:resource.id,page:1,perPage:20,q:'',status:'all',sort:'modified_desc'}):null;
    return <>{animalsAvailable && <nav aria-label="관리 업무"><a className="button" href="/admin/animals">개체관리</a></nav>}<AuthenticatedWorkspace actorLabel={workspace.actor.label} resources={workspace.resources} initialResourceId={resource?.id??null} initialPage={initialPage}/></>;
  } catch(error) {
    const message=error instanceof CmsSourceError?error.message:'기존 자료 연결을 확인해 주세요.';
    return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트"/>
      <h1>관리자 로그인</h1><p role="status">{message}</p><p>기존 위액트 관리자 계정으로 로그인해 업무를 시작합니다.</p>
      <a className="button" href={loginUrl}>관리자 계정으로 로그인</a>
      {animalsAvailable && <p><a className="button" href="/admin/animals">개체관리</a></p>}
      {hasSourceCookie && <EntryLogout/>}
    </main>;
  }
}
