import {beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AnimalPage from '../src/app/admin/animals/page';
const h=vi.hoisted(()=>({headers:vi.fn(),list:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('@/server/owned-cms-animal-runtime',()=>({ownedCmsAnimalRuntime:{list:h.list}}));
const page={items:[{id:'e1421946-9047-4c01-b648-994433365967',version:1,name:'나무',species:'dog',description:'구조',publication:'draft',updatedAt:'2026-10-11T00:00:00Z'}],operations:{view:true,create:true,edit:true},asOf:'2026-10-11T00:00:00Z'};
beforeEach(()=>{vi.clearAllMocks();h.headers.mockResolvedValue(new Headers({cookie:'__Host-weact-cms='+'a'.repeat(64)}));h.list.mockResolvedValue(page);});
describe('native animal management entry',()=>{
 it('shows actor-owned Next animal drafts and create action',async()=>{render(await AnimalPage());expect(screen.getByRole('heading',{name:'개체관리'})).toBeTruthy();expect(screen.getByRole('link',{name:/나무/}).getAttribute('href')).toBe('/admin/animals/e1421946-9047-4c01-b648-994433365967');expect(screen.getByRole('link',{name:'새 구조 동물 기록'}).getAttribute('href')).toBe('/admin/animals/new');expect(h.list).toHaveBeenCalledWith('a'.repeat(64));});
 it('hides private data from an anonymous visitor',async()=>{h.headers.mockResolvedValueOnce(new Headers());render(await AnimalPage());expect(h.list).not.toHaveBeenCalled();expect(screen.getByRole('status').textContent).toContain('로그인');expect(screen.queryByText('나무')).toBeNull();});
 it('shows unavailable message when native storage fails',async()=>{h.list.mockRejectedValueOnce(new Error());render(await AnimalPage());expect(screen.getByRole('alert').textContent).toContain('불러오지');});
});
