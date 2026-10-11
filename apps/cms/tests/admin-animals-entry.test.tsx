import {beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AnimalPage from '../src/app/admin/animals/page';

const h=vi.hoisted(()=>({headers:vi.fn(),session:vi.fn(),access:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('@/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:h.session}}));
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({access:{resolve:h.access}})}));
vi.mock('../src/app/admin/native-admin-section',()=>({NativeAdminSection:()=> <p>동물 관리 전환 화면</p>}));
const grant={actorId:'actor-1',resource:'animals',view:true,fullRead:false,create:false,edit:true,delete:false,publish:false};
beforeEach(()=>{vi.clearAllMocks();h.headers.mockResolvedValue(new Headers({cookie:'__Host-weact-cms='+'a'.repeat(64)}));h.session.mockResolvedValue({actorId:'actor-1'});h.access.mockResolvedValue(grant);});

describe('animal management native entry authorization',()=>{
 it('shows the Next animal section only to an actor with the explicit view grant',async()=>{render(await AnimalPage());expect(screen.getByText('동물 관리 전환 화면')).toBeTruthy();expect(h.access).toHaveBeenCalledWith('actor-1','animals');});
 it('hides the section when the native grant is absent',async()=>{h.access.mockResolvedValueOnce(null);render(await AnimalPage());expect(screen.queryByText('동물 관리 전환 화면')).toBeNull();expect(screen.getByRole('status').textContent).toContain('권한');});
 it('rejects a grant bound to a different actor',async()=>{h.access.mockResolvedValueOnce({...grant,actorId:'another-actor'});render(await AnimalPage());expect(screen.queryByText('동물 관리 전환 화면')).toBeNull();});
 it('does not expose the management section to an anonymous visitor',async()=>{h.headers.mockResolvedValueOnce(new Headers());render(await AnimalPage());expect(h.access).not.toHaveBeenCalled();expect(screen.queryByText('동물 관리 전환 화면')).toBeNull();});
});
