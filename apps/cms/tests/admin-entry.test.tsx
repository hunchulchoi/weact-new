import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const mocks = vi.hoisted(() => ({
  cookie: null as string | null,
  resolve: vi.fn(),
  access: vi.fn(),
  workspace: vi.fn(),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: async () => new Headers(mocks.cookie ? { cookie: mocks.cookie } : {}) }));
vi.mock('next/navigation', () => ({ redirect: (path: string) => mocks.redirect(path), notFound: () => mocks.notFound() }));
vi.mock('@/server/owned-cms-session-runtime', () => ({ ownedCmsSessionRuntime: { resolve: mocks.resolve } }));
vi.mock('@/server/cms-postgres-runtime', () => ({ cmsPostgresRuntime: () => ({ access: { resolve: mocks.access }, legacyCmsReads: { workspace: mocks.workspace } }) }));
vi.mock('@/components/OwnedCmsLoginForm', () => ({ OwnedCmsLoginForm: () => <form>native login</form> }));
vi.mock('@/components/authenticated-workspace', () => ({ AuthenticatedWorkspace: (props: {actorLabel:string;resources:{id:string}[];initialResourceId:string|null;initialPage:null}) => <div data-testid="imported-workspace">{props.actorLabel}:{props.initialResourceId}:{props.resources.length}:{String(props.initialPage)}</div> }));

import AdminPage from '../src/app/admin/page';
import LoginPage from '../src/app/admin/login/page';
import ImportedContentPage from '../src/app/admin/imported-content/page';

const token = 'a'.repeat(64);
beforeEach(() => {
  mocks.cookie = null;
  mocks.resolve.mockReset().mockResolvedValue({ actorId: 'actor-1' });
  mocks.access.mockReset().mockResolvedValue(null);
  mocks.workspace.mockReset().mockResolvedValue({actor:{id:'actor-1',label:'actor-1'},resources:[{id:'stories.rescue',label:'구조 소식',group:'stories',type:'stories',placement:'stories.rescue',publicUrl:null,operations:{view:true,create:false,edit:true,delete:false}}]});
  mocks.redirect.mockReset();
  mocks.notFound.mockReset();
});

describe('native admin SSR entry', () => {
  it('shows the native login route without consulting PostgreSQL when no Next session cookie exists', async () => {
    const html = renderToStaticMarkup(await AdminPage());
    expect(html).toContain('href="/admin/login"');
    expect(html).not.toContain('wp-login.php');
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it('opens only the native owner-draft CMS for an authenticated session', async () => {
    mocks.cookie = `__Host-weact-cms=${token}`;
    const html = renderToStaticMarkup(await AdminPage());
    expect(html).toContain('href="/admin/dashboard"');
    expect(html).toContain('관리자 대시보드');
    expect(html).toContain('href="/admin/owned-drafts"');
    expect(html).toContain('활동 소식 관리');
    expect(html).toContain('href="/admin/imported-content"');
    expect(html).toContain('가져온 글 관리');
    expect(mocks.resolve).toHaveBeenCalledWith(token);
    expect(mocks.access).toHaveBeenCalledWith('actor-1','popups');
    expect(mocks.access).toHaveBeenCalledWith('actor-1','animals');
    expect(mocks.access).toHaveBeenCalledWith('actor-1','schedules');
    expect(html).not.toContain('data-testid="workspace"');
  });

  it('fails closed to native login when the session is expired or access is denied', async () => {
    mocks.cookie = `__Host-weact-cms=${token}`;
    mocks.resolve.mockRejectedValueOnce(new Error('AUTH_REQUIRED'));
    const html = renderToStaticMarkup(await AdminPage());
    expect(html).toContain('href="/admin/login"');
    expect(mocks.access).not.toHaveBeenCalled();
  });

  it('mounts the imported article workspace only for a live session with story access', async () => {
    mocks.cookie = `__Host-weact-cms=${token}`;
    const html = renderToStaticMarkup(await ImportedContentPage());
    expect(html).toContain('data-testid="imported-workspace"');
    expect(html).toContain('actor-1:stories.rescue:1:null');
    expect(mocks.workspace).toHaveBeenCalledWith('actor-1');
  });

  it('redirects an unauthenticated imported article request to native login', async () => {
    mocks.redirect.mockImplementation(path => { throw new Error(`redirect:${path}`); });
    await expect(ImportedContentPage()).rejects.toThrow('redirect:/admin/login');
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
