import {beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AdminPage from '@/app/admin/page';
const h=vi.hoisted(()=>({headers:vi.fn(),session:vi.fn(),access:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('@/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:h.session}}));
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({access:{resolve:h.access}})}));
vi.mock('@/components/EntryLogout',()=>({EntryLogout:()=> <button>로그아웃</button>}));
beforeEach(()=>{vi.clearAllMocks();h.headers.mockResolvedValue(new Headers({cookie:'__Host-weact-cms='+'a'.repeat(64)}));h.session.mockResolvedValue({actorId:'actor-1'});h.access.mockResolvedValue(null);});

describe('native admin hub excludes unported client management',()=>{
 it('does not advertise legacy client account or policy screens',async()=>{render(await AdminPage());expect(screen.queryByRole('link',{name:'클라이언트 계정'})).toBeNull();expect(screen.queryByRole('link',{name:'메뉴 권한'})).toBeNull();expect(screen.getByRole('link',{name:'활동 소식 관리'})).toBeTruthy();});
 it('does not probe authorities for unported client features',async()=>{render(await AdminPage());expect(h.access).toHaveBeenCalledTimes(3);expect(h.access).not.toHaveBeenCalledWith('actor-1','client-accounts');expect(h.access).not.toHaveBeenCalledWith('actor-1','client-permissions');});
});
