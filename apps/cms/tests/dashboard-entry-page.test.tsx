import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
const h=vi.hoisted(()=>({headers:vi.fn(),request:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('../src/server/dashboard-http',()=>({dashboardRequest:h.request}));
vi.mock('../src/components/DashboardWorkspace',()=>({DashboardWorkspace:({initialDashboard}:{initialDashboard:unknown})=><div data-testid="dashboard-props">{JSON.stringify(initialDashboard)}</div>}));
vi.mock('../src/components/EntryLogout',()=>({EntryLogout:()=> <button type="button">로그아웃</button>}));
import DashboardPage from '../src/app/admin/dashboard/page';
const cookie='__Host-weact-cms='+'a'.repeat(64);
const dashboard={actorLabel:'담당자',asOf:'2026-10-10T06:00:00Z',timeZone:'Asia/Seoul',animals:null,content:[],contentMode:'modified',donations:{status:'not_connected'}};
beforeEach(()=>{h.headers.mockResolvedValue(new Headers({cookie}));h.request.mockResolvedValue(Response.json(dashboard));});
afterEach(()=>{vi.clearAllMocks();vi.restoreAllMocks();});
describe('native PostgreSQL dashboard entry',()=>{
 it('loads through the Next dashboard handler and does not pass session credentials to the client',async()=>{const tree=await DashboardPage();render(tree);expect(h.request).toHaveBeenCalledOnce();const request=h.request.mock.calls[0]![0] as Request;expect(new URL(request.url).pathname).toBe('/api/cms/dashboard');expect(request.headers.get('cookie')).toBe(cookie);expect(JSON.parse(screen.getByTestId('dashboard-props').textContent!)).toEqual(dashboard);expect(JSON.stringify(tree)).not.toContain(cookie);});
 it('passes the published mode to the native dashboard reader',async()=>{render(await DashboardPage({searchParams:Promise.resolve({content:'published'})}));const request=h.request.mock.calls[0]![0] as Request;expect(new URL(request.url).search).toBe('?content=published');});
 it.each([{content:['published','modified']},{content:'invalid'},{actor:'7'}])('rejects unsupported SSR query before reading data %j',async query=>{render(await DashboardPage({searchParams:Promise.resolve(query)}));expect(h.request).not.toHaveBeenCalled();expect(screen.queryByTestId('dashboard-props')).toBeNull();});
 it.each([[401,'로그인이 필요합니다.'],[403,'이 계정에는 대시보드 열람 권한이 없습니다.']] as const)('does not render private data after source response %i',async(status,message)=>{h.request.mockResolvedValueOnce(Response.json({error:{code:'AUTH_REQUIRED'}},{status}));render(await DashboardPage());expect(screen.getByRole('status').textContent).toBe(message);expect(screen.queryByTestId('dashboard-props')).toBeNull();expect(screen.getByRole('button',{name:'로그아웃'})).toBeTruthy();});
 it('returns a redacted state when PostgreSQL is unavailable',async()=>{h.request.mockResolvedValueOnce(Response.json({error:{code:'SOURCE_UNAVAILABLE',message:'private SQL'}} ,{status:503}));render(await DashboardPage());expect(screen.getByRole('status').textContent).toBe('대시보드 연결을 확인해 주세요.');expect(document.body.innerHTML).not.toContain('private SQL');});
});
