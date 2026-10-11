import { headers } from 'next/headers';
import { readOwnedCmsSessionToken } from '@/server/owned-cms-session-http';
import { ownedCmsSessionRuntime } from '@/server/owned-cms-session-runtime';
import { cmsPostgresRuntime } from '@/server/cms-postgres-runtime';
import { EntryLogout } from '@/components/EntryLogout';

export const dynamic = 'force-dynamic';

function Entry({ message = '위액트 CMS 계정으로 로그인해 업무를 시작합니다.', showLogout = false }: { message?: string; showLogout?: boolean }) {
  return <main id="main" className="entry">
    <img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트" />
    <h1>관리자 로그인</h1>
    <p role="status">{message}</p>
    <a className="button" href="/admin/login">CMS 계정으로 로그인</a>
    {showLogout && <EntryLogout />}
  </main>;
}

export default async function AdminPage() {
  const cookie = (await headers()).get('cookie');
  const token = readOwnedCmsSessionToken(new Request('https://weact.invalid/admin', { headers: { cookie: cookie ?? '' } }));
  if (!token) return <Entry />;

  try {
    const session = await ownedCmsSessionRuntime.resolve(token);
    const db = cmsPostgresRuntime();
    const links: Array<{ href: string; label: string }> = [
      { href: '/admin/dashboard', label: '관리자 대시보드' },
      { href: '/admin/owned-drafts', label: '활동 소식 관리' },
    ];
    try {
      const workspace = await db.legacyCmsReads.workspace(session.actorId);
      if (workspace.resources.some(resource => resource.type === 'stories' && resource.operations.view)) {
        links.push({ href: '/admin/imported-content', label: '가져온 글 관리' });
      }
    } catch {
      // Hide imported articles when that catalog or the actor's grants are unavailable.
    }
    for (const [resource, href, label] of [
      ['popups', '/admin/popups', '팝업 관리'],
      ['animals', '/admin/animals', '개체관리'],
      ['schedules', '/admin/schedules', '일정 관리'],
    ] as const) {
      try {
        const grant = await db.access.resolve(session.actorId, resource);
        if (grant?.actorId === session.actorId && grant.resource === resource && grant.view) {
          links.push({ href, label });
        }
      } catch {
        // A failing feature grant hides only that feature's navigation.
      }
    }

    return <main id="main" className="entry admin-home">
      <img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트" />
      <h1>위액트 CMS</h1>
      <p>활동 소식과 운영 메뉴를 관리합니다.</p>
      <EntryLogout />
      <nav aria-label="관리 메뉴" className="admin-tools">
        {links.map(link => <a className="button button-primary" href={link.href} key={link.href}>{link.label}</a>)}
      </nav>
    </main>;
  } catch {
    return <Entry message="로그인이 만료되었거나 이 계정에 CMS 자료 열람 권한이 없습니다." showLogout />;
  }
}
