import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import DashboardPage from '../src/app/admin/dashboard/page';
import {CmsSourceError} from '../src/server/wordpress-source';
const h=vi.hoisted(()=>({headers:vi.fn(),load:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('../src/server/config',()=>({loadConfig:()=>({sourceOrigin:'https://weact-new.devfor.link',publicOrigin:'https://weact-new.devfor.link'})}));
vi.mock('../src/server/dashboard-source',()=>({CmsDashboardSource:class{load=h.load;}}));
vi.mock('../src/components/DashboardWorkspace',()=>({DashboardWorkspace:({initialDashboard}:{initialDashboard:unknown})=><div data-testid="dashboard-props">{JSON.stringify(initialDashboard)}</div>}));
const cookie='wordpress_logged_in_'+'a'.repeat(32)+'=private-cookie';
const dashboard={actorLabel:'담당자',asOf:'2026-10-10T06:00:00Z',timeZone:'Asia/Seoul',animals:null,content:[],donations:{status:'not_connected'}};
beforeEach(()=>{h.headers.mockResolvedValue(new Headers({cookie}));h.load.mockResolvedValue(dashboard);});
afterEach(()=>{vi.clearAllMocks();vi.restoreAllMocks();});
describe('private dashboard server entry',()=>{
 it('loads only through the server source and passes no credentials to the client',async()=>{const tree=await DashboardPage();render(tree);expect(h.load).toHaveBeenCalledWith(cookie);expect(JSON.parse(screen.getByTestId('dashboard-props').textContent!)).toEqual(dashboard);expect(JSON.stringify(tree)).not.toContain('private-cookie');});
 it.each([['AUTH_REQUIRED',401,'로그인이 필요합니다.'],['FORBIDDEN',403,'접근 권한이 없습니다.']] as const)('clears data after %s and offers existing token logout',async(code,status,message)=>{h.load.mockRejectedValueOnce(new CmsSourceError(code,status));const tree=await DashboardPage();render(tree);expect(screen.getByRole('status').textContent).toBe(message);expect(screen.queryByTestId('dashboard-props')).toBeNull();expect(screen.getByRole('button',{name:'로그아웃'})).toBeTruthy();expect(JSON.stringify(tree)).not.toContain('private-cookie');});
 it('does not show logout without a valid source cookie',async()=>{h.headers.mockResolvedValueOnce(new Headers());h.load.mockRejectedValueOnce(new CmsSourceError('AUTH_REQUIRED',401));render(await DashboardPage());expect(screen.queryByRole('button',{name:'로그아웃'})).toBeNull();});
 it('redacts unexpected source failure details',async()=>{h.load.mockRejectedValueOnce(new Error('secret password private-cookie'));render(await DashboardPage());expect(screen.getByRole('status').textContent).toBe('대시보드 연결을 확인해 주세요.');expect(document.body.innerHTML).not.toContain('secret');});
});
