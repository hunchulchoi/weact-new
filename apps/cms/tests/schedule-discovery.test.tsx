import {beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AdminPage from '../src/app/admin/page';
const h=vi.hoisted(()=>({session:vi.fn(),access:vi.fn(),headers:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('../src/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:h.session}}));
vi.mock('../src/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({access:{resolve:h.access}})}));
vi.mock('../src/components/EntryLogout',()=>({EntryLogout:()=> <button>로그아웃</button>}));
const token='a'.repeat(64),cookie=`__Host-weact-cms=${token}`;
beforeEach(()=>{vi.clearAllMocks();h.headers.mockResolvedValue(new Headers({cookie}));h.session.mockResolvedValue({actorId:'actor-9'});h.access.mockImplementation(async(actorId:string,resource:string)=>resource==='schedules'?{actorId,resource,view:true}:null);});
describe('independent schedule menu discovery',()=>{
 it('offers an explicitly authorized native schedule menu',async()=>{render(await AdminPage());expect(screen.getByRole('link',{name:'일정 관리'}).getAttribute('href')).toBe('/admin/schedules');expect(screen.getByRole('link',{name:'활동 소식 관리'}).getAttribute('href')).toBe('/admin/owned-drafts');expect(document.body.innerHTML).not.toContain(token);});
 it('hides the schedule entry when native authority is denied',async()=>{h.access.mockImplementation(async(_actorId:string,resource:string)=>{if(resource==='schedules')throw new Error('FORBIDDEN');return null;});render(await AdminPage());expect(screen.queryByRole('link',{name:'일정 관리'})).toBeNull();});
 it('hides a grant attached to another actor',async()=>{h.access.mockImplementation(async(actorId:string,resource:string)=>resource==='schedules'?{actorId:'other',resource,view:true}:null);render(await AdminPage());expect(screen.queryByRole('link',{name:'일정 관리'})).toBeNull();});
 it('does not probe native authorities for anonymous visitors',async()=>{h.headers.mockResolvedValueOnce(new Headers());render(await AdminPage());expect(h.session).not.toHaveBeenCalled();expect(h.access).not.toHaveBeenCalled();expect(screen.queryByRole('link',{name:'일정 관리'})).toBeNull();});
});

// These fixtures grant no client-management authority; keep unit tests offline.
vi.mock('../src/server/client-accounts-source',()=>({ClientAccountsSource:class{load=()=>Promise.reject(new Error('No accounts authority in this fixture'));}}));
vi.mock('../src/server/client-permissions-source',()=>({ClientPermissionsSource:class{load=()=>Promise.reject(new Error('No policy authority in this fixture'));}}));

// This fixture grants no board presentation authority; keep it offline.
vi.mock('@/server/board-layout-source',()=>({BoardLayoutSource:class{read=()=>Promise.reject(new Error('No board authority in this fixture'));}}));
