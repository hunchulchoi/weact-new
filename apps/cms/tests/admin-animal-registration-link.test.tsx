import {beforeEach,describe,expect,it,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AnimalPage from '@/app/admin/animals/page';
const h=vi.hoisted(()=>({headers:vi.fn(),resolveSession:vi.fn(),resolveAccess:vi.fn(),animals:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('@/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:h.resolveSession}}));
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({pool:{},access:{resolve:h.resolveAccess}})}));
vi.mock('@/infrastructure/postgres-legacy-public-read-repository',()=>({PostgresLegacyPublicReadRepository:class{animals=h.animals;}}));
vi.mock('@/components/CmsLiveFilters',()=>({CmsLiveFilters:()=>null}));
vi.mock('@/components/CmsAnimalGrid',()=>({CmsAnimalGrid:()=>null}));
const grant={actorId:'admin',resource:'animals',view:true,create:true,edit:true};
beforeEach(()=>{vi.clearAllMocks();h.headers.mockResolvedValue(new Headers({cookie:'__Host-weact-cms='+'a'.repeat(64)}));h.resolveSession.mockResolvedValue({actorId:'admin',identityVersion:'sha256:'+'b'.repeat(64)});h.resolveAccess.mockResolvedValue(grant);h.animals.mockResolvedValue({items:[],total:0,page:1,perPage:24});});
describe('animal catalog registration action',()=>{
 it('links directly to registration with an explicit current create grant',async()=>{render(await AnimalPage({searchParams:Promise.resolve({})}));expect(screen.getByRole('link',{name:'새 구조 동물 기록'}).getAttribute('href')).toBe('/admin/animals/new');expect(screen.getByRole('link',{name:'비공개 개체 초안'})).toBeTruthy();});
 it('does not infer registration permission from view or edit',async()=>{h.resolveAccess.mockResolvedValue({...grant,create:false});render(await AnimalPage({searchParams:Promise.resolve({})}));expect(screen.queryByRole('link',{name:'새 구조 동물 기록'})).toBeNull();expect(screen.getByRole('link',{name:'비공개 개체 초안'})).toBeTruthy();});
 it('does not expose a registration action without resource view permission',async()=>{h.resolveAccess.mockResolvedValue({...grant,view:false});render(await AnimalPage({searchParams:Promise.resolve({})}));expect(screen.getByRole('alert').textContent).toContain('조회 권한');expect(screen.queryByRole('link')).toBeNull();expect(h.animals).not.toHaveBeenCalled();});
});
