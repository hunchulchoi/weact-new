import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
import {render,screen} from '@testing-library/react';
import AdminPage from '@/app/admin/page';
import {CmsSourceError} from '@/server/wordpress-source';
const h=vi.hoisted(()=>({headers:vi.fn(),authenticate:vi.fn(),workspace:vi.fn(),accounts:vi.fn(),permissions:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('@/server/config',()=>({loadConfig:()=>({sourceOrigin:'https://weact-new.devfor.link',publicOrigin:'https://weact-new.devfor.link'})}));
vi.mock('@/server/wordpress-source',async original=>({...await original<typeof import('@/server/wordpress-source')>(),WordPressSource:class{authenticate=h.authenticate;workspace=h.workspace;}}));
vi.mock('@/server/animal-source',()=>({AnimalSource:class{authenticate=()=>Promise.reject(null);}}));
vi.mock('@/server/popup-source',()=>({PopupSource:class{authenticate=()=>Promise.reject(null);}}));
vi.mock('@/server/schedule-source',()=>({ScheduleSource:class{authenticate=()=>Promise.reject(null);}}));
vi.mock('@/server/client-accounts-source',()=>({ClientAccountsSource:class{load=h.accounts;}}));
vi.mock('@/server/client-permissions-source',()=>({ClientPermissionsSource:class{load=h.permissions;}}));
vi.mock('@/components/authenticated-workspace',()=>({AuthenticatedWorkspace:()=> <div>콘텐츠 업무</div>}));
const cookie='wordpress_logged_in_'+'a'.repeat(32)+'=private';
beforeEach(()=>{h.headers.mockResolvedValue(new Headers({Cookie:cookie}));h.authenticate.mockResolvedValue({actorId:7});h.workspace.mockResolvedValue({actor:{id:7,label:'관리자'},resources:[]});h.accounts.mockResolvedValue({actor:{id:7,label:'관리자'},clients:[{label:'PRIVATECLIENT'}]});h.permissions.mockResolvedValue({actor:{id:7,label:'관리자'},clients:[{label:'PRIVATEPOLICY'}]});});
afterEach(()=>vi.clearAllMocks());
describe('independent native management navigation',()=>{
 it('shows only native-authorized management links without embedding private snapshots',async()=>{render(await AdminPage());expect(screen.getByRole('link',{name:'메뉴 권한'}).getAttribute('href')).toBe('/admin/client-permissions');expect(screen.getByRole('link',{name:'클라이언트 계정'}).getAttribute('href')).toBe('/admin/client-accounts');expect(document.body.innerHTML).not.toMatch(/PRIVATECLIENT|PRIVATEPOLICY|private/);});
 it('keeps account delegation separate from developer policy access',async()=>{h.permissions.mockRejectedValueOnce(new CmsSourceError('FORBIDDEN',403));render(await AdminPage());expect(screen.queryByRole('link',{name:'메뉴 권한'})).toBeNull();expect(screen.getByRole('link',{name:'클라이언트 계정'})).toBeTruthy();});
 it('allows delegated accounts navigation when ordinary content menus were revoked',async()=>{h.authenticate.mockRejectedValueOnce(new CmsSourceError('FORBIDDEN',403));h.permissions.mockRejectedValueOnce(new CmsSourceError('FORBIDDEN',403));render(await AdminPage());expect(screen.getByRole('link',{name:'클라이언트 계정'})).toBeTruthy();expect(screen.queryByRole('link',{name:'메뉴 권한'})).toBeNull();});
 it('discards cross-actor links and content on an inconsistent authority response',async()=>{h.accounts.mockResolvedValueOnce({actor:{id:8,label:'다른 계정'},clients:[]});render(await AdminPage());expect(screen.queryByRole('link',{name:'메뉴 권한'})).toBeNull();expect(screen.queryByRole('link',{name:'클라이언트 계정'})).toBeNull();expect(screen.queryByText('콘텐츠 업무')).toBeNull();});
 it('does not read account or policy snapshots without an unambiguous native cookie',async()=>{h.headers.mockResolvedValueOnce(new Headers());h.authenticate.mockRejectedValueOnce(new CmsSourceError('AUTH_REQUIRED',401));render(await AdminPage());expect(h.accounts).not.toHaveBeenCalled();expect(h.permissions).not.toHaveBeenCalled();});
});

// This fixture grants no board presentation authority; keep it offline.
vi.mock('@/server/board-layout-source',()=>({BoardLayoutSource:class{read=()=>Promise.reject(new Error('No board authority in this fixture'));}}));
