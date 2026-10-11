import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import PermissionPage from '@/app/admin/client-permissions/page';
import AccountsPage from '@/app/admin/client-accounts/page';

const mocks=vi.hoisted(()=>({headers:vi.fn(),resolve:vi.fn()}));
vi.mock('next/headers',()=>({headers:mocks.headers}));
vi.mock('@/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:mocks.resolve}}));

const token='a'.repeat(64),cookie='__Host-weact-cms='+token;
beforeEach(()=>{mocks.headers.mockResolvedValue(new Headers({cookie}));mocks.resolve.mockResolvedValue({actorId:'legacy-user:7',sessionId:'abcdef12-1234-4234-8234-123456789012',expiresAt:Date.now()+60_000,identityVersion:'sha256:'+'a'.repeat(64)});});
afterEach(()=>vi.clearAllMocks());

describe('Next-owned client management entry pages',()=>{
 it.each([['permissions',PermissionPage,'메뉴 권한'],['accounts',AccountsPage,'클라이언트 계정']] as const)('requires a current Next session for the %s section',async(_mode,Page,title)=>{
  const tree=await Page();render(tree);
  expect(mocks.headers).toHaveBeenCalledOnce();expect(mocks.resolve).toHaveBeenCalledWith(token);
  expect(screen.getByRole('main')).toBeTruthy();expect(screen.getByRole('heading',{level:1,name:title})).toBeTruthy();
  expect(screen.getByRole('status').textContent).toContain('아직 새 저장소에 연결되지 않았습니다');
  expect(screen.getByRole('link',{name:'콘텐츠 관리'}).getAttribute('href')).toBe('/admin');
  expect(screen.getByRole('link',{name:'활동 소식 관리'}).getAttribute('href')).toBe('/admin/owned-drafts');
  expect(JSON.stringify(tree)).not.toContain(token);
 });

 it('does not accept or forward the retired WordPress login cookie',async()=>{
  mocks.headers.mockResolvedValueOnce(new Headers({cookie:'wordpress_logged_in_'+ 'a'.repeat(32)+'=legacy-secret'}));
  render(await AccountsPage());
  expect(mocks.resolve).not.toHaveBeenCalled();expect(screen.getByRole('status').textContent).toBe('로그인이 필요합니다.');
  expect(screen.getByRole('link',{name:'CMS 계정으로 로그인'}).getAttribute('href')).toBe('/admin/login');
  expect(document.body.textContent).not.toContain('legacy-secret');
 });

 it('sends expired and malformed Next sessions back to the native login page',async()=>{
  mocks.resolve.mockRejectedValueOnce(new Error('private session row'));
  render(await PermissionPage());
  expect(screen.getByRole('status').textContent).toBe('로그인이 필요합니다.');
  expect(document.body.innerHTML).not.toContain('private session row');
  mocks.headers.mockResolvedValueOnce(new Headers({cookie:'__Host-weact-cms=not-a-token'}));
  render(await AccountsPage());
  expect(mocks.resolve).toHaveBeenCalledTimes(1);
  expect(screen.getAllByRole('status').at(-1)?.textContent).toBe('로그인이 필요합니다.');
 });
});
