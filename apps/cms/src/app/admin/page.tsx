import { headers } from 'next/headers';
import { readOwnedCmsSessionToken } from '@/server/owned-cms-session-http';
import { ownedCmsSessionRuntime } from '@/server/owned-cms-session-runtime';
import { cmsPostgresRuntime } from '@/server/cms-postgres-runtime';
import { EntryLogout } from '@/components/EntryLogout';
import {redirect} from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const cookie = (await headers()).get('cookie');
  const token = readOwnedCmsSessionToken(new Request('https://weact.invalid/admin', { headers: { cookie: cookie ?? '' } }));
  if (!token) redirect('/admin/login');

  try {
    const session = await ownedCmsSessionRuntime.resolve(token);
    const db = cmsPostgresRuntime();
    const links: Array<{ href: string; label: string }> = [
      { href: '/admin/dashboard', label: '관리자 대시보드' },
      { href: '/admin/owned-drafts', label: '활동 소식 관리' },
    ];
    for (const [resource, href, label] of [
      ['popups', '/admin/popups', '팝업 관리'],
      ['animals', '/admin/animals', '입양 관리'],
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
    redirect('/admin/login');
  }
}
