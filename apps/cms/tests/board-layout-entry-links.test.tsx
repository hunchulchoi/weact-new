import {beforeEach,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AdminPage from '@/app/admin/page';
const h=vi.hoisted(()=>({headers:vi.fn(),session:vi.fn(),access:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('@/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:h.session}}));
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({access:{resolve:h.access}})}));
vi.mock('@/components/EntryLogout',()=>({EntryLogout:()=> <button>로그아웃</button>}));
beforeEach(()=>{vi.clearAllMocks();h.headers.mockResolvedValue(new Headers({cookie:'__Host-weact-cms='+'a'.repeat(64)}));h.session.mockResolvedValue({actorId:'actor-1'});h.access.mockResolvedValue(null);});

it('keeps the WordPress board layout screen out of the native admin hub until it is ported',async()=>{render(await AdminPage());expect(screen.queryByRole('link',{name:'게시판 표시 설정'})).toBeNull();expect(screen.getByRole('link',{name:'활동 소식 관리'})).toBeTruthy();expect(h.access).toHaveBeenCalledTimes(3);});
