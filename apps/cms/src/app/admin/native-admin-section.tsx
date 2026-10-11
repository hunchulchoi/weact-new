import { headers } from 'next/headers';
import { readOwnedCmsSessionToken } from '@/server/owned-cms-session-http';
import { ownedCmsSessionRuntime } from '@/server/owned-cms-session-runtime';

export async function NativeAdminSection({ title, description }: { title: string; description: string }) {
  const cookie = (await headers()).get('cookie');
  const token = readOwnedCmsSessionToken(new Request('https://weact.invalid/admin', { headers: { cookie: cookie ?? '' } }));
  if (token) {
    try {
      await ownedCmsSessionRuntime.resolve(token);
      return <main id="main" className="entry">
        <h1>{title}</h1>
        <p role="status">이 관리 화면은 Next CMS 전환 대상이며 아직 새 저장소에 연결되지 않았습니다.</p>
        <p>{description}</p>
        <p><a className="button" href="/admin">콘텐츠 관리</a></p>
        <p><a href="/admin/owned-drafts">활동 소식 관리</a></p>
      </main>;
    } catch {
      // Expired sessions are sent to the native login route below.
    }
  }

  return <main id="main" className="entry">
    <img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트" />
    <h1>{title}</h1>
    <p role="status">로그인이 필요합니다.</p>
    <p>{description}</p>
    <a className="button" href="/admin/login">CMS 계정으로 로그인</a>
  </main>;
}
