import {beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AnimalPage from '../src/app/admin/animals/page';
import {AnimalWorkspace} from '../src/components/AnimalWorkspace';
import {EMPTY_ANIMAL_FILTERS} from '../src/contracts/domain-animals';
import {readOwnedCmsSessionToken} from '../src/server/owned-cms-session-http';
import {animalManagementRuntime} from '@/server/animal-management-runtime';

const h=vi.hoisted(()=>({headers:vi.fn(),list:vi.fn(),detail:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('@/server/animal-management-runtime',()=>({animalManagementRuntime:{list:h.list,detail:h.detail}}));
const token='a'.repeat(64),id='b35ce31e-6228-5387-9984-697c51cd7293';
const page={items:[{id,version:3,name:'나무',species:'dog',protection:'in_care',adoption:'available',application:'open',publication:'published',isPublic:true,publicTab:'available',updatedAt:'2026-10-10T01:02:03.123456Z',canEdit:false}],total:1,offset:0,limit:24 as const,hasMore:false};
const record={...page.items[0],sex:'female',canEdit:true,canChangeState:{adoption:true,application:true},notes:{breed:null,size:null,birthDate:null,rescueDate:null,rescueLocation:null,rescueProject:null,health:'건강 메모',personality:null,care:null,rescueBackground:null}};
beforeEach(()=>{vi.clearAllMocks();h.headers.mockResolvedValue(new Headers({cookie:'__Host-weact-cms='+token}));h.list.mockResolvedValue(page);h.detail.mockResolvedValue(record);});
describe('native animal management entry',()=>{
 it('renders the imported animal catalog with its preserved UUID and native admin workspace',async()=>{
  expect(animalManagementRuntime.list).toBe(h.list);
  expect(readOwnedCmsSessionToken(new Request('https://weact.invalid',{headers:{cookie:'__Host-weact-cms='+token}}))).toBe(token);
  const tree=await AnimalPage();expect(h.headers).toHaveBeenCalledOnce();expect((await h.headers.mock.results[0]?.value).get('cookie')).toBe('__Host-weact-cms='+token);expect(tree.type).toBe(AnimalWorkspace);expect(h.list).toHaveBeenCalledWith(token,EMPTY_ANIMAL_FILTERS);render(tree);expect(screen.getByRole('heading',{name:'개체관리'})).toBeTruthy();expect(screen.getByRole('button',{name:'나무 상세 보기'})).toBeTruthy();
  expect(h.list).toHaveBeenCalledWith(token,EMPTY_ANIMAL_FILTERS);expect(tree.type).toBe(AnimalWorkspace);expect(tree.props.photosEnabled).toBe(false);expect(tree.props.initialPage.items[0].id).toBe(id);
 });
 it('loads a requested detail by its stable UUID and rejects invalid navigation',async()=>{
  const tree=await AnimalPage({searchParams:Promise.resolve({id})});expect(h.detail).toHaveBeenCalledWith(token,id);expect(tree.props.initialDetail.id).toBe(id);
  const invalid=await AnimalPage({searchParams:Promise.resolve({id:'not-an-uuid'})});render(invalid);expect(screen.getByRole('alert').textContent).toContain('불러오지');expect(h.detail).toHaveBeenCalledOnce();
 });
 it('keeps animal rows private for anonymous visitors',async()=>{h.headers.mockResolvedValueOnce(new Headers());render(await AnimalPage());expect(screen.getByRole('status').textContent).toContain('로그인');expect(h.list).not.toHaveBeenCalled();});
});
