import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import PopupPage from '../src/app/admin/popups/page';
import {CmsPopupServiceError} from '../src/application/owned-cms-popup-service';
import {CmsSessionError} from '../src/application/cms-session-resolver';
const h=vi.hoisted(()=>({headers:vi.fn(),list:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('../src/server/owned-cms-popup-runtime',()=>({ownedCmsPopupRuntime:{list:h.list}}));
vi.mock('../src/components/PopupWorkspace',()=>({PopupWorkspace:(props:Record<string,unknown>)=><div data-testid="popup-props">{JSON.stringify(props)}</div>}));
const token='a'.repeat(64),page={items:[],operations:{view:true,create:false,edit:false,stop:false},asOf:'2026-10-10T06:00:00Z'};
beforeEach(()=>{h.headers.mockResolvedValue(new Headers({cookie:`__Host-weact-cms=${token}`}));h.list.mockResolvedValue(page);});
afterEach(()=>{vi.clearAllMocks();vi.restoreAllMocks();});
describe('Next popup management entry',()=>{
 it('resolves the native session and passes only permitted popup records',async()=>{const tree=await PopupPage();render(tree);expect(h.list).toHaveBeenCalledWith(token);expect(JSON.parse(screen.getByTestId('popup-props').textContent!)).toEqual({actorLabel:'CMS 관리자',initialPage:page});expect(JSON.stringify(tree)).not.toContain(token);});
 it('sends expired native sessions to the native login',async()=>{h.list.mockRejectedValueOnce(new CmsSessionError('AUTH_REQUIRED'));render(await PopupPage());expect(screen.getByText('로그인이 필요합니다.')).toBeTruthy();expect(screen.queryByTestId('popup-props')).toBeNull();});
 it('hides popup data when explicit view permission is missing',async()=>{h.list.mockRejectedValueOnce(new CmsPopupServiceError('FORBIDDEN'));render(await PopupPage());expect(screen.getByRole('alert').textContent).toContain('조회 권한');expect(screen.queryByTestId('popup-props')).toBeNull();});
 it('redacts storage failures',async()=>{h.list.mockRejectedValueOnce(new Error('private database secret'));render(await PopupPage());expect(screen.getByRole('alert').textContent).toContain('불러오지 못했습니다');expect(document.body.innerHTML).not.toContain('private database secret');});
 it('does not query without the native cookie',async()=>{h.headers.mockResolvedValueOnce(new Headers());render(await PopupPage());expect(h.list).not.toHaveBeenCalled();expect(screen.getByRole('link',{name:'CMS 계정으로 로그인'})).toBeTruthy();});
});
