import {beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AdminPage from '../src/app/admin/page';
import {CmsSourceError} from '../src/server/wordpress-source';
const h=vi.hoisted(()=>({animal:vi.fn(),cms:vi.fn(),workspace:vi.fn(),items:vi.fn(),headers:vi.fn()}));
vi.mock('../src/server/popup-source',()=>({PopupSource:class{async authenticate(){throw new Error('No popup authority in this fixture');}}}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('../src/server/config',()=>({loadConfig:()=>({sourceOrigin:'https://weact-new.devfor.link',publicOrigin:'https://weact-new.devfor.link'})}));
vi.mock('../src/server/animal-source',()=>({AnimalSource:class{authenticate=h.animal;}}));
vi.mock('../src/server/wordpress-source',async original=>({...await original<typeof import('../src/server/wordpress-source')>(),WordPressSource:class{authenticate=h.cms;workspace=h.workspace;items=h.items;}}));
vi.mock('../src/components/authenticated-workspace',()=>({AuthenticatedWorkspace:()=> <p>콘텐츠 작업 화면</p>}));
beforeEach(()=>{vi.clearAllMocks();h.headers.mockResolvedValue(new Headers({cookie:'wordpress_logged_in_'+'a'.repeat(32)+'=private-cookie'}));h.cms.mockRejectedValue(new CmsSourceError('FORBIDDEN',403));h.animal.mockResolvedValue({session:{cookie:'private-cookie',restNonce:'private-nonce'},actorLabel:'운영자'});});
describe('independent management navigation',()=>{
 it('lets an animal-only actor find management even if CMS view is denied',async()=>{render(await AdminPage());expect(screen.getByRole('link',{name:'개체관리'}).getAttribute('href')).toBe('/admin/animals');expect(document.body.innerHTML).not.toMatch(/private-cookie|private-nonce/);});
 it('never uses CMS permission as the animal grant',async()=>{h.cms.mockResolvedValue({});h.workspace.mockResolvedValue({actor:{label:'운영자'},resources:[]});h.animal.mockRejectedValue(new CmsSourceError('FORBIDDEN',403));render(await AdminPage());expect(screen.queryByRole('link',{name:'개체관리'})).toBeNull();});
 it('shows authorized management beside the existing content workspace',async()=>{h.cms.mockResolvedValue({});h.workspace.mockResolvedValue({actor:{label:'운영자'},resources:[]});render(await AdminPage());expect(screen.getByRole('link',{name:'개체관리'})).toBeTruthy();expect(screen.getByText('콘텐츠 작업 화면')).toBeTruthy();});
 it('does not probe domain authentication for anonymous entry',async()=>{h.headers.mockResolvedValue(new Headers());render(await AdminPage());expect(h.animal).not.toHaveBeenCalled();expect(screen.queryByRole('link',{name:'개체관리'})).toBeNull();});
});

vi.mock('../src/server/schedule-source',()=>({ScheduleSource:class{authenticate=()=>Promise.reject(new Error('Unavailable'));}}));

// These fixtures grant no client-management authority; keep unit tests offline.
vi.mock('../src/server/client-accounts-source',()=>({ClientAccountsSource:class{load=()=>Promise.reject(new Error('No accounts authority in this fixture'));}}));
vi.mock('../src/server/client-permissions-source',()=>({ClientPermissionsSource:class{load=()=>Promise.reject(new Error('No policy authority in this fixture'));}}));

// This fixture grants no board presentation authority; keep it offline.
vi.mock('@/server/board-layout-source',()=>({BoardLayoutSource:class{read=()=>Promise.reject(new Error('No board authority in this fixture'));}}));
