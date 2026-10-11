import {beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AdminPage from '../src/app/admin/page';
import {CmsSourceError} from '../src/server/wordpress-source';
const h=vi.hoisted(()=>({schedule:vi.fn(),animal:vi.fn(),cms:vi.fn(),headers:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('../src/server/config',()=>({loadConfig:()=>({sourceOrigin:'https://weact-new.devfor.link',publicOrigin:'https://weact-new.devfor.link'})}));
vi.mock('../src/server/schedule-source',()=>({ScheduleSource:class{authenticate=h.schedule;}}));
vi.mock('../src/server/popup-source',()=>({PopupSource:class{authenticate=()=>Promise.reject(new CmsSourceError('FORBIDDEN',403));}}));
vi.mock('../src/server/animal-source',()=>({AnimalSource:class{authenticate=h.animal;}}));
vi.mock('../src/server/wordpress-source',async original=>({...await original<typeof import('../src/server/wordpress-source')>(),WordPressSource:class{authenticate=h.cms;}}));
beforeEach(()=>{vi.clearAllMocks();h.headers.mockResolvedValue(new Headers({cookie:'wordpress_logged_in_'+'a'.repeat(32)+'=private-cookie'}));h.cms.mockRejectedValue(new CmsSourceError('FORBIDDEN',403));h.animal.mockRejectedValue(new CmsSourceError('FORBIDDEN',403));h.schedule.mockResolvedValue({session:{actorId:9,cookie:'private-cookie',restNonce:'private-nonce'},actorLabel:'일정 담당자'});});
describe('independent schedule menu discovery',()=>{
 it('offers the schedule-only actor a permitted menu from the native login return',async()=>{render(await AdminPage());expect(screen.getByRole('link',{name:'일정 관리'}).getAttribute('href')).toBe('/admin/schedules');expect(screen.queryByRole('link',{name:'개체관리'})).toBeNull();expect(document.body.innerHTML).not.toMatch(/private-cookie|private-nonce/);});
 it('hides the schedule entry when schedule native authority is denied',async()=>{h.schedule.mockRejectedValueOnce(new CmsSourceError('FORBIDDEN',403));render(await AdminPage());expect(screen.queryByRole('link',{name:'일정 관리'})).toBeNull();});
 it('hides sibling menus when successful session authorities disagree',async()=>{h.cms.mockResolvedValueOnce({actorId:10});render(await AdminPage());expect(screen.queryByRole('link',{name:'일정 관리'})).toBeNull();});
 it('does not probe anonymous schedule authority',async()=>{h.headers.mockResolvedValueOnce(new Headers());render(await AdminPage());expect(h.schedule).not.toHaveBeenCalled();expect(screen.queryByRole('link',{name:'일정 관리'})).toBeNull();});
});

// These fixtures grant no client-management authority; keep unit tests offline.
vi.mock('../src/server/client-accounts-source',()=>({ClientAccountsSource:class{load=()=>Promise.reject(new Error('No accounts authority in this fixture'));}}));
vi.mock('../src/server/client-permissions-source',()=>({ClientPermissionsSource:class{load=()=>Promise.reject(new Error('No policy authority in this fixture'));}}));

// This fixture grants no board presentation authority; keep it offline.
vi.mock('@/server/board-layout-source',()=>({BoardLayoutSource:class{read=()=>Promise.reject(new Error('No board authority in this fixture'));}}));
