import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AnimalPage from '../src/app/admin/animals/page';
import {AnimalManagementServiceError} from '../src/application/animal-management-service';
const holder=vi.hoisted(()=>({headers:vi.fn(),list:vi.fn(),detail:vi.fn()}));
vi.mock('next/headers',()=>({headers:holder.headers}));
vi.mock('@/server/animal-management-runtime',()=>({animalManagementRuntime:{list:holder.list,detail:holder.detail}}));
const cookie='__Host-weact-cms='+'a'.repeat(64),page={items:[],total:0,offset:0,limit:24 as const,hasMore:false};
beforeEach(()=>{holder.headers.mockResolvedValue(new Headers({cookie}));holder.list.mockResolvedValue(page);holder.detail.mockResolvedValue(null);});
afterEach(()=>{vi.clearAllMocks();});
describe('native animal server entry',()=>{
 it('renders Next-owned animal data without leaking its opaque session token',async()=>{const tree=await AnimalPage();render(tree);expect(screen.getByRole('heading',{name:'개체관리'})).toBeTruthy();expect(holder.list).toHaveBeenCalledOnce();expect(holder.list.mock.calls[0]?.[0]).toBe('a'.repeat(64));expect(JSON.stringify(tree)).not.toContain(cookie);});
 it('offers the Next CMS login when anonymous',async()=>{holder.headers.mockResolvedValueOnce(new Headers());render(await AnimalPage());expect(screen.getByRole('status').textContent).toBe('로그인이 필요합니다.');expect(screen.getByRole('link',{name:'CMS 계정으로 로그인'}).getAttribute('href')).toBe('/admin/login');expect(holder.list).not.toHaveBeenCalled();});
 it('reports view denial without rendering animal data',async()=>{holder.list.mockRejectedValueOnce(new AnimalManagementServiceError('FORBIDDEN'));render(await AnimalPage());expect(screen.getByRole('alert').textContent).toBe('이 계정에는 개체관리 조회 권한이 없습니다.');});
 it('redacts database failures and validates initial navigation',async()=>{holder.list.mockRejectedValueOnce(new Error('private SQL token'));render(await AnimalPage());expect(screen.getByRole('alert').textContent).toContain('잠시 후');expect(document.body.textContent).not.toContain('private SQL');});
});
