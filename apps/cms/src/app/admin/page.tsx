import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { AuthenticatedWorkspace } from '@/components/authenticated-workspace';
import { readOwnedCmsSessionToken } from '@/server/owned-cms-session-http';
import { ownedCmsSessionRuntime } from '@/server/owned-cms-session-runtime';
import { cmsPostgresRuntime } from '@/server/cms-postgres-runtime';
import { RESOURCE_IDS } from '@/server/source-contract';
import { parseCmsGridQuery } from '@/lib/cms-grid-navigation';
import { DEFAULT_CMS_FILTERS } from '@/contracts/cms-grid-navigation';
import type { AdminQuery } from '@/server/admin-navigation';

export const dynamic = 'force-dynamic';

function nativeNavigation(query: AdminQuery) {
  const { id, ...gridQuery } = query;
  const navigation = parseCmsGridQuery(gridQuery, RESOURCE_IDS);
  if (id !== undefined && (typeof id !== 'string' || !navigation.resource || !/^legacy:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))) {
    throw new Error('Invalid CMS navigation');
  }
  return { ...navigation, id: id ?? null };
}

function Entry({ message = '위액트 CMS 계정으로 로그인해 업무를 시작합니다.' }: { message?: string }) {
  return <main id="main" className="entry">
    <img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트" />
    <h1>관리자 로그인</h1>
    <p role="status">{message}</p>
    <a className="button" href="/admin/login">CMS 계정으로 로그인</a>
  </main>;
}

export default async function AdminPage({ searchParams }: { searchParams?: Promise<AdminQuery> } = {}) {
  const cookie = (await headers()).get('cookie');
  const token = readOwnedCmsSessionToken(new Request('https://weact.invalid/admin', { headers: { cookie: cookie ?? '' } }));
  if (!token) return <Entry />;

  try {
    const session = await ownedCmsSessionRuntime.resolve(token);
    const reader = cmsPostgresRuntime().legacyCmsReads;
    const workspace = await reader.workspace(session.actorId);
    const navigation = nativeNavigation(searchParams ? await searchParams : {});
    const resource = navigation.resource
      ? workspace.resources.find(item => item.id === navigation.resource && item.operations.view)
      : workspace.resources.find(item => item.id === 'stories.rescue') ?? workspace.resources[0];
    if (navigation.resource && !resource) throw new Error('Forbidden resource');

    const initialDocument = navigation.id && resource
      ? await reader.detail(session.actorId, resource.id, navigation.id)
      : null;
    const initialPage = resource && !initialDocument && !navigation.id
      ? await reader.items(session.actorId, {
        resource: resource.id,
        page: navigation.page,
        perPage: 20,
        ...(isStoryResource(resource.id) ? navigation.filters : DEFAULT_CMS_FILTERS),
      })
      : null;

    return <AuthenticatedWorkspace
      actorLabel={workspace.actor.label}
      resources={workspace.resources}
      initialResourceId={resource?.id ?? null}
      initialPage={initialPage}
      initialFilters={navigation.filters}
      initialPageNumber={navigation.page}
      {...(initialDocument ? { initialDocument } : {})}
    />;
  } catch {
    return <Entry message="로그인이 만료되었거나 이 계정에 CMS 자료 열람 권한이 없습니다." />;
  }
}

function isStoryResource(id: string) {
  return id.startsWith('stories.') && id !== 'stories.intro';
}
