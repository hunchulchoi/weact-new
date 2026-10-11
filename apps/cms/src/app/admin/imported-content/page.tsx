import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { AuthenticatedWorkspace } from '@/components/authenticated-workspace';
import { readOwnedCmsSessionToken } from '@/server/owned-cms-session-http';
import { ownedCmsSessionRuntime } from '@/server/owned-cms-session-runtime';
import { cmsPostgresRuntime } from '@/server/cms-postgres-runtime';

export const dynamic = 'force-dynamic';
export const metadata = { title: '가져온 활동 소식 관리' };

export default async function ImportedContentPage() {
  const cookie = (await headers()).get('cookie');
  const token = readOwnedCmsSessionToken(new Request('https://weact.invalid/admin/imported-content', { headers: { cookie: cookie ?? '' } }));
  if (!token) redirect('/admin/login');

  let workspace: Awaited<ReturnType<ReturnType<typeof cmsPostgresRuntime>['legacyCmsReads']['workspace']>>;
  try {
    const session = await ownedCmsSessionRuntime.resolve(token);
    workspace = await cmsPostgresRuntime().legacyCmsReads.workspace(session.actorId);
  } catch {
    redirect('/admin');
  }
  const resources = workspace.resources.filter(resource => resource.type === 'stories' && resource.operations.view);
  if (resources.length === 0) notFound();
  return <AuthenticatedWorkspace actorLabel={workspace.actor.label} resources={resources}
    initialResourceId={resources[0]!.id} initialPage={null} />;
}
