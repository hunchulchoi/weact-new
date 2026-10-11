import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const mocks = vi.hoisted(() => ({
  cookie: null as string | null,
  resolve: vi.fn(),
  workspace: vi.fn(),
  items: vi.fn(),
  detail: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: async () => new Headers(mocks.cookie ? { cookie: mocks.cookie } : {}) }));
vi.mock('next/navigation', () => ({ redirect: (path: string) => mocks.redirect(path) }));
vi.mock('@/server/owned-cms-session-runtime', () => ({ ownedCmsSessionRuntime: { resolve: mocks.resolve } }));
vi.mock('@/server/cms-postgres-runtime', () => ({ cmsPostgresRuntime: () => ({ legacyCmsReads: { workspace: mocks.workspace, items: mocks.items, detail: mocks.detail } }) }));
vi.mock('@/components/authenticated-workspace', () => ({ AuthenticatedWorkspace: (props: Record<string, unknown>) => <div data-testid="workspace" data-resource={props.initialResourceId} /> }));
vi.mock('@/components/OwnedCmsLoginForm', () => ({ OwnedCmsLoginForm: () => <form>native login</form> }));

import AdminPage from '../src/app/admin/page';
import LoginPage from '../src/app/admin/login/page';

const token = 'a'.repeat(64);
const resource = { id: 'stories.rescue', label: '구조 소식', group: '활동 소식', type: 'stories', placement: '게시판', publicUrl: 'https://example.test', operations: { view: true, create: false, edit: false, delete: false } };

beforeEach(() => {
  mocks.cookie = null;
  mocks.resolve.mockReset().mockResolvedValue({ actorId: 'actor-1' });
  mocks.workspace.mockReset().mockResolvedValue({ actor: { id: 'actor-1', label: '관리자' }, resources: [resource], writesEnabled: false });
  mocks.items.mockReset().mockResolvedValue({ items: [], total: 0, page: 1, perPage: 20, hasMore: false });
  mocks.detail.mockReset();
  mocks.redirect.mockReset();
});

describe('native admin SSR entry', () => {
  it('shows the native login route without consulting PostgreSQL when no Next session cookie exists', async () => {
    const html = renderToStaticMarkup(await AdminPage());
    expect(html).toContain('href="/admin/login"');
    expect(html).not.toContain('wp-login.php');
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it('loads the legacy catalog through PostgreSQL for an authenticated native session', async () => {
    mocks.cookie = `__Host-weact-cms=${token}`;
    const html = renderToStaticMarkup(await AdminPage());
    expect(html).toContain('data-testid="workspace"');
    expect(mocks.resolve).toHaveBeenCalledWith(token);
    expect(mocks.workspace).toHaveBeenCalledWith('actor-1');
    expect(mocks.items).toHaveBeenCalledWith('actor-1', expect.objectContaining({ resource: 'stories.rescue', page: 1, perPage: 20 }));
  });

  it('fails closed to native login when the session is expired or access is denied', async () => {
    mocks.cookie = `__Host-weact-cms=${token}`;
    mocks.resolve.mockRejectedValueOnce(new Error('AUTH_REQUIRED'));
    const html = renderToStaticMarkup(await AdminPage());
    expect(html).toContain('href="/admin/login"');
    expect(mocks.workspace).not.toHaveBeenCalled();
  });

  it('redirects already authenticated users away from the login form', async () => {
    mocks.cookie = `__Host-weact-cms=${token}`;
    mocks.redirect.mockImplementation(() => { throw new Error('redirect'); });
    await expect(LoginPage()).rejects.toThrow('redirect');
    expect(mocks.redirect).toHaveBeenCalledWith('/admin');
  });

  it('keeps unauthenticated users on the native login form', async () => {
    const html = renderToStaticMarkup(await LoginPage());
    expect(html).toContain('native login');
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
});
