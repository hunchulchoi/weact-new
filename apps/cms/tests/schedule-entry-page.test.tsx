import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import SchedulePage from '../src/app/admin/schedules/page';
import {CmsSessionError} from '../src/application/cms-session-resolver';
import {CmsScheduleServiceError} from '../src/application/owned-cms-schedule-service';
const h=vi.hoisted(()=>({headers:vi.fn(),token:vi.fn(),list:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('../src/server/owned-cms-session-http',()=>({readOwnedCmsSessionToken:h.token}));
vi.mock('../src/server/owned-cms-schedule-runtime',()=>({ownedCmsScheduleRuntime:{list:h.list}}));
vi.mock('../src/components/ScheduleWorkspace',()=>({ScheduleWorkspace:(props:Record<string,unknown>)=><div data-testid="schedule-props">{JSON.stringify(props)}</div>}));
const page={items:[],operations:{view:true,create:false,edit:false,stop:false},asOf:'2026-10-10T06:00:00Z'};
beforeEach(()=>{h.headers.mockResolvedValue(new Headers({cookie:'__Host-weact-cms='+'a'.repeat(64)}));h.token.mockReturnValue('a'.repeat(64));h.list.mockResolvedValue(page);});
afterEach(()=>{vi.clearAllMocks();vi.restoreAllMocks();});
describe('Next native schedule management entry',()=>{
 it('passes only the public workspace label and authorized records after a native session token',async()=>{render(await SchedulePage());expect(h.token).toHaveBeenCalledOnce();expect(h.list).toHaveBeenCalledWith('a'.repeat(64));expect(JSON.parse(screen.getByTestId('schedule-props').textContent!)).toEqual({actorLabel:'CMS 담당자',initialPage:page});expect(document.body.innerHTML).not.toContain('a'.repeat(64));});
 it('requires explicit schedule view grant',async()=>{h.list.mockRejectedValueOnce(new CmsScheduleServiceError('FORBIDDEN'));render(await SchedulePage());expect(screen.getByRole('alert').textContent).toContain('일정 조회 권한');expect(screen.queryByTestId('schedule-props')).toBeNull();});
 it('treats revoked native sessions as login required',async()=>{h.list.mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));render(await SchedulePage());expect(screen.getByRole('status').textContent).toContain('로그인이 필요합니다');});
 it('does not resolve data for anonymous visitors and redacts storage errors',async()=>{h.token.mockReturnValueOnce(null);render(await SchedulePage());expect(screen.getByRole('status').textContent).toContain('로그인이 필요합니다');expect(h.list).not.toHaveBeenCalled();h.list.mockRejectedValueOnce(new Error('secret'));render(await SchedulePage());expect(screen.getByRole('alert').textContent).toContain('불러오지 못했습니다');expect(document.body.innerHTML).not.toContain('secret');});
});
