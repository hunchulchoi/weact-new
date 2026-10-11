import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AdminPage from '../src/app/admin/page';
import {CmsSourceError} from '../src/server/wordpress-source';
const holder=vi.hoisted(()=>({headers:vi.fn(),authenticate:vi.fn(),workspace:vi.fn(),items:vi.fn()}));
vi.mock('../src/server/popup-source',()=>({PopupSource:class{async authenticate(){throw new Error('No popup authority in this fixture');}}}));
vi.mock('next/headers',()=>({headers:holder.headers}));
vi.mock('../src/server/animal-source',()=>({AnimalSource:class {async authenticate(){throw new Error('No domain authority in this fixture');}}}));
vi.mock('../src/server/config',()=>({loadConfig:()=>({sourceOrigin:'https://weact-new.devfor.link',publicOrigin:'https://weact-new.devfor.link'})}));
vi.mock('../src/server/wordpress-source',async original=>{const real=await original<typeof import('../src/server/wordpress-source')>();return {...real,WordPressSource:class {authenticate=holder.authenticate;workspace=holder.workspace;items=holder.items;}};});
const cookie='wordpress_logged_in_'+'a'.repeat(32)+'=signed-secret-cookie';
beforeEach(()=>{holder.headers.mockResolvedValue(new Headers({cookie}));holder.authenticate.mockRejectedValue(new CmsSourceError('FORBIDDEN',403));holder.workspace.mockReset();holder.items.mockReset();});
afterEach(()=>{vi.restoreAllMocks();vi.clearAllMocks();vi.unstubAllGlobals();});
describe('server entry logout availability',()=>{
 it.each([['FORBIDDEN',403],['AUTH_REQUIRED',401]] as const)('offers logout when native cookie is present and auth returns %s',async(code,status)=>{holder.authenticate.mockRejectedValue(new CmsSourceError(code,status));const tree=await AdminPage();render(tree);expect(screen.getByRole('button',{name:'로그아웃'})).toBeTruthy();expect(holder.headers).toHaveBeenCalledTimes(1);expect(JSON.stringify(tree)).not.toContain('signed-secret-cookie');expect(document.body.innerHTML).not.toContain('signed-secret-cookie');expect(screen.getByRole('link',{name:'관리자 계정으로 로그인'})).toBeTruthy();});
 it.each([null,'analytics=secret','wordpress_logged_in_bad=secret',cookie+'; '+cookie])('keeps anonymous/malformed cookie entry free of logout %s',async(raw)=>{holder.headers.mockResolvedValue(raw===null?new Headers():new Headers({cookie:raw}));render(await AdminPage());expect(screen.queryByRole('button',{name:'로그아웃'})).toBeNull();expect(holder.headers).toHaveBeenCalledTimes(1);});
});

vi.mock('../src/server/schedule-source',()=>({ScheduleSource:class{authenticate=()=>Promise.reject(new Error('Unavailable'));}}));

// These fixtures grant no client-management authority; keep unit tests offline.
vi.mock('../src/server/client-accounts-source',()=>({ClientAccountsSource:class{load=()=>Promise.reject(new Error('No accounts authority in this fixture'));}}));
vi.mock('../src/server/client-permissions-source',()=>({ClientPermissionsSource:class{load=()=>Promise.reject(new Error('No policy authority in this fixture'));}}));

// This fixture grants no board presentation authority; keep it offline.
vi.mock('@/server/board-layout-source',()=>({BoardLayoutSource:class{read=()=>Promise.reject(new Error('No board authority in this fixture'));}}));
