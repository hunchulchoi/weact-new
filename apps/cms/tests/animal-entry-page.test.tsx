import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AnimalPage from '../src/app/admin/animals/page';
import {CmsSessionError} from '../src/application/cms-session-resolver';
import {OwnedAnimalServiceError} from '../src/application/owned-animal-service';
import type {OwnedAnimalPage} from '../src/contracts/owned-animals';

const state=vi.hoisted(()=>({headers:vi.fn(),resolve:vi.fn(),list:vi.fn()}));
vi.mock('next/headers',()=>({headers:state.headers}));
vi.mock('../src/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:state.resolve}}));
vi.mock('../src/server/owned-cms-animal-runtime',()=>({ownedCmsAnimalRuntime:{list:state.list}}));

const token='b'.repeat(64),cookie='__Host-weact-cms='+token;
const page:OwnedAnimalPage={items:[],asOf:'2026-10-11T00:00:00Z',operations:{view:true,create:true,edit:true}};
beforeEach(()=>{state.headers.mockResolvedValue(new Headers({cookie}));state.resolve.mockResolvedValue({actorId:'legacy-user:9',sessionId:'abcdef12-1234-4234-8234-123456789012',expiresAt:Date.now()+60_000,identityVersion:'sha256:'+'a'.repeat(64)});state.list.mockResolvedValue(page);});
afterEach(()=>{vi.clearAllMocks();vi.restoreAllMocks();});

describe('Next-owned animal management entry',()=>{
 it('renders the PostgreSQL-owned draft workspace without forwarding the opaque session token',async()=>{
  const tree=await AnimalPage();render(tree);
  expect(screen.getByRole('heading',{name:'개체관리'})).toBeTruthy();expect(screen.getByText('저장된 구조 동물 초안이 없습니다.')).toBeTruthy();
  expect(screen.getByRole('link',{name:'새 구조 동물 기록'}).getAttribute('href')).toBe('/admin/animals/new');
  expect(state.headers).toHaveBeenCalledOnce();expect(state.list).toHaveBeenCalledWith(token);
  expect(JSON.stringify(tree)).not.toContain(token);expect(document.body.textContent).not.toContain('wordpress');
 });

 it('requires the Next CMS cookie and never authenticates with a WordPress cookie',async()=>{
  state.headers.mockResolvedValueOnce(new Headers({cookie:'wordpress_logged_in_'+ 'a'.repeat(32)+'=legacy-secret'}));
  render(await AnimalPage());expect(screen.getByRole('status').textContent).toBe('로그인이 필요합니다.');
  expect(screen.getByRole('link',{name:'CMS 계정으로 로그인'}).getAttribute('href')).toBe('/admin/login');
  expect(state.resolve).not.toHaveBeenCalled();expect(state.list).not.toHaveBeenCalled();expect(document.body.textContent).not.toContain('legacy-secret');
 });

 it('returns to native login when the persisted session has expired',async()=>{
  state.list.mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));
  render(await AnimalPage());expect(screen.getByRole('status').textContent).toBe('로그인이 필요합니다.');
  expect(state.list).toHaveBeenCalledWith(token);expect(screen.queryByRole('link',{name:'새 구조 동물 기록'})).toBeNull();
 });

 it('discards animal data and denies an account without view authority',async()=>{
  state.list.mockRejectedValueOnce(new OwnedAnimalServiceError('FORBIDDEN'));
  render(await AnimalPage());expect(screen.getByRole('alert').textContent).toBe('이 계정에는 개체관리 조회 권한이 없습니다.');
  expect(screen.queryByText('저장된 구조 동물 초안이 없습니다.')).toBeNull();expect(screen.queryByRole('link',{name:'새 구조 동물 기록'})).toBeNull();
 });

 it('does not expose raw session or database failure details',async()=>{
  state.list.mockRejectedValueOnce(new Error('cookie='+token+' database password'));render(await AnimalPage());
  expect(screen.getByRole('alert').textContent).toBe('개체 초안을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
  expect(document.body.innerHTML).not.toContain(token);expect(document.body.innerHTML).not.toContain('database password');
 });
});
