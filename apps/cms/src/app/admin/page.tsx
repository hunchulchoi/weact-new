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
      <p className="cms-eyebrow">YOUR WORKSPACE</p>
      <h1>오늘도 함께, 위액트.</h1>
      <p>새로운 소식을 기록하고 운영 현황을 관리하세요.</p>
      <EntryLogout />
      <nav aria-label="관리 메뉴" className="admin-tools">
        {links.map((link,index) => <a className="cms-menu-card" href={link.href} key={link.href}><span className="cms-card-index">0{index+1}</span><h2>{link.label}</h2><p>{({'/admin/dashboard':'콘텐츠와 운영 현황을 한눈에 확인하세요.','/admin/owned-drafts':'활동의 순간을 기록하고 소식을 관리하세요.','/admin/popups':'방문자에게 전할 안내 문구를 관리하세요.','/admin/animals':'보호 중인 동물의 기록을 살펴보세요.','/admin/schedules':'위액트의 활동 일정을 확인하고 관리하세요.'} as Record<string,string>)[link.href]}</p><span className="cms-card-link">관리 화면 열기 <span aria-hidden="true">↗</span></span></a>)}
      </nav>
    </main>;
  } catch {
    redirect('/admin/login');
  }
}
