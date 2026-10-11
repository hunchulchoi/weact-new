import { headers } from 'next/headers';
import type { CmsDashboard } from '@/contracts/dashboard';
import { DashboardWorkspace } from '@/components/DashboardWorkspace';
import { EntryLogout } from '@/components/EntryLogout';
import { dashboardRequest } from '@/server/dashboard-http';
import { dashboardSelection } from '@/server/dashboard-selection';

export const dynamic = 'force-dynamic';

function DashboardMessage({ message, showLogout = false }: { message: string; showLogout?: boolean }) {
  return <main id="main" className="entry">
    <img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트" />
    <h1>관리자 대시보드</h1>
    <p role="status">{message}</p>
    <a className="button" href="/admin">관리자 메뉴로 이동</a>
    {showLogout && <EntryLogout />}
  </main>;
}

export default async function DashboardPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> } = {}) {
  let mode;
  try {
    mode = dashboardSelection((await searchParams) ?? {});
  } catch {
    return <DashboardMessage message="요청한 대시보드 화면을 확인해 주세요." />;
  }

  const cookie = (await headers()).get('cookie') ?? '';
  const request = new Request(`https://weact.invalid/api/cms/dashboard${mode === 'published' ? '?content=published' : ''}`, {
    headers: { cookie },
  });
  const response = await dashboardRequest(request);
  if (response.status === 200) {
    const dashboard = await response.json() as CmsDashboard;
    return <DashboardWorkspace initialDashboard={dashboard} />;
  }

  if (response.status === 401) return <DashboardMessage message="로그인이 필요합니다." showLogout />;
  if (response.status === 403) return <DashboardMessage message="이 계정에는 대시보드 열람 권한이 없습니다." showLogout />;
  return <DashboardMessage message="대시보드 연결을 확인해 주세요." showLogout />;
}
