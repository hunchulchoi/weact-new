import { afterEach,beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

const mocks = vi.hoisted(() => ({
  cookie: null as string | null,
  resolve: vi.fn(),
  access: vi.fn(),
  redirect: vi.fn(),
}));

vi.mock('next/headers', () => ({ headers: async () => new Headers(mocks.cookie ? { cookie: mocks.cookie } : {}) }));
vi.mock('next/navigation', () => ({ redirect: (path: string) => mocks.redirect(path) }));
vi.mock('@/server/owned-cms-session-runtime', () => ({ ownedCmsSessionRuntime: { resolve: mocks.resolve } }));
vi.mock('@/server/cms-postgres-runtime', () => ({ cmsPostgresRuntime: () => ({ access: { resolve: mocks.access } }) }));
vi.mock('@/components/OwnedCmsLoginForm', () => ({ OwnedCmsLoginForm: ({demoEnabled=false}:{demoEnabled?:boolean}) => <form data-demo-enabled={String(demoEnabled)}>native login</form> }));

import AdminPage from '../src/app/admin/page';
import LoginPage from '../src/app/admin/login/page';

const token = 'a'.repeat(64);
beforeEach(() => {
  mocks.cookie = null;
  mocks.resolve.mockReset().mockResolvedValue({ actorId: 'actor-1' });
  mocks.access.mockReset().mockResolvedValue(null);
  mocks.redirect.mockReset();
});
afterEach(()=>vi.unstubAllEnvs());

describe('native admin SSR entry', () => {
  it('redirects the operator entry straight to the native login page without consulting PostgreSQL', async () => {
    mocks.redirect.mockImplementation((path:string)=>{throw new Error('redirect:'+path);});
    await expect(AdminPage()).rejects.toThrow('redirect:/admin/login');
    expect(mocks.redirect).toHaveBeenCalledWith('/admin/login');
    expect(mocks.resolve).not.toHaveBeenCalled();
  });

  it('opens only the native owner-draft CMS for an authenticated session', async () => {
    mocks.cookie = `__Host-weact-cms=${token}`;
    const html = renderToStaticMarkup(await AdminPage());
    expect(html).toContain('href="/admin/dashboard"');
    expect(html).toContain('관리자 대시보드');
    expect(html).toContain('href="/admin/owned-drafts"');
    expect(html).toContain('활동 소식 관리');
    expect(mocks.resolve).toHaveBeenCalledWith(token);
    expect(mocks.access).toHaveBeenCalledWith('actor-1','popups');
    expect(mocks.access).toHaveBeenCalledWith('actor-1','animals');
    expect(mocks.access).toHaveBeenCalledWith('actor-1','schedules');
    expect(html).not.toContain('data-testid="workspace"');
  });

  it('fails closed to native login when the session is expired or access is denied', async () => {
    mocks.cookie = `__Host-weact-cms=${token}`;
    mocks.resolve.mockRejectedValueOnce(new Error('AUTH_REQUIRED'));
    mocks.redirect.mockImplementation((path:string)=>{throw new Error('redirect:'+path);});
    await expect(AdminPage()).rejects.toThrow('redirect:/admin/login');
    expect(mocks.redirect).toHaveBeenCalledWith('/admin/login');
    expect(mocks.access).not.toHaveBeenCalled();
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

  it('renders only a demo availability flag while keeping configured credentials server-side',async()=>{
    vi.stubEnv('WEACT_CMS_DEMO_LOGIN_ID','demo-only-identifier');
    vi.stubEnv('WEACT_CMS_DEMO_LOGIN_PASSWORD','demo-only-password');
    const html=renderToStaticMarkup(await LoginPage());
    expect(html).toContain('data-demo-enabled="true"');
    expect(html).not.toContain('demo-only-identifier');expect(html).not.toContain('demo-only-password');
  });
});
