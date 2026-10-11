import {describe,it,expect,vi,afterEach,beforeEach} from 'vitest';
import {render,screen} from '@testing-library/react';
import PermissionPage from '@/app/admin/client-permissions/page';
import AccountsPage from '@/app/admin/client-accounts/page';
import {CLIENT_PERMISSION_RESOURCES,clientPermissionResourceType,clientPermissionIsPage} from '@/contracts/client-permissions';
import {CmsSourceError} from '@/server/wordpress-source';
const mocks=vi.hoisted(()=>({headers:vi.fn(),accounts:vi.fn(),permissions:vi.fn()}));
vi.mock('next/headers',()=>({headers:mocks.headers}));
vi.mock('@/server/config',()=>({loadConfig:()=>({sourceOrigin:'https://weact-new.devfor.link',publicOrigin:'https://weact-new.devfor.link'})}));
vi.mock('@/server/client-accounts-source',()=>({ClientAccountsSource:class{load=mocks.accounts;}}));
vi.mock('@/server/client-permissions-source',()=>({ClientPermissionsSource:class{load=mocks.permissions;}}));
vi.mock('@/components/PermissionMatrixWorkspace',()=>({PermissionMatrixWorkspace:(props:unknown)=><main id="main"><h1>메뉴 권한 확인</h1><pre data-testid="permission-props">{JSON.stringify(props)}</pre></main>}));
vi.mock('@/components/ClientAccountList',()=>({ClientAccountList:(props:unknown)=><pre data-testid="account-props">{JSON.stringify(props)}</pre>}));
const cookie='wordpress_logged_in_'+'a'.repeat(32)+'=secret-cookie';
const page={actor:{id:7,label:'담당자'},version:'sha256:'+'a'.repeat(64),canEdit:false,clients:[],delegation:{create:false,delete:true}};
const permissionPage={actor:page.actor,version:page.version,canEdit:false,resources:CLIENT_PERMISSION_RESOURCES.map(id=>({id,label:id,type:clientPermissionResourceType(id),operations:{view:'unset',create:clientPermissionIsPage(id)?'na':'unset',edit:'unset',delete:clientPermissionIsPage(id)?'na':'unset'}})),clients:[]};
beforeEach(()=>{mocks.headers.mockResolvedValue(new Headers({Cookie:cookie}));mocks.accounts.mockResolvedValue(page);mocks.permissions.mockResolvedValue(permissionPage);});
afterEach(()=>vi.clearAllMocks());
describe('current authorized management server entries',()=>{
 it.each([['permissions',PermissionPage,mocks.permissions,'permission-props'],['accounts',AccountsPage,mocks.accounts,'account-props']] as const)('loads native %s before rendering only projected data',async(_name,Page,load,testId)=>{const tree=await Page();render(tree);expect(load).toHaveBeenCalledWith(cookie);expect(screen.getByTestId(testId).textContent).toContain('canEdit');expect(JSON.stringify(tree)).not.toContain('secret-cookie');expect(screen.getByRole('button',{name:'로그아웃'})).toBeTruthy();});
 it.each([['AUTH_REQUIRED',401],['FORBIDDEN',403]]as const)('discards snapshots on %s',async(code,status)=>{mocks.permissions.mockRejectedValueOnce(new CmsSourceError(code,status));render(await PermissionPage());expect(screen.queryByTestId('permission-props')).toBeNull();expect(screen.getByRole('status').textContent).toBe(status===401?'로그인이 필요합니다.':'메뉴 권한을 열람할 개발자 권한이 없습니다.');});
 it('does not send anonymous credentials or offer logout',async()=>{mocks.headers.mockResolvedValueOnce(new Headers());mocks.accounts.mockRejectedValueOnce(new CmsSourceError('AUTH_REQUIRED',401));render(await AccountsPage());expect(screen.queryByTestId('account-props')).toBeNull();expect(screen.queryByRole('button',{name:'로그아웃'})).toBeNull();});
 it('redacts source exceptions and validates management entry query before source access',async()=>{mocks.accounts.mockRejectedValueOnce(new Error('private row password SQL'));render(await AccountsPage());expect(document.body.innerHTML).not.toContain('private row');expect(screen.getByRole('status').textContent).toBe('클라이언트 계정 연결을 확인해 주세요.');mocks.accounts.mockClear();render(await AccountsPage({searchParams:Promise.resolve({userId:'1'})}));expect(mocks.accounts).not.toHaveBeenCalled();});
});

it('opts in to local draft review only after the developer permission source receipt succeeds',async()=>{render(await PermissionPage());const props=JSON.parse(screen.getByTestId('permission-props').textContent!);expect(props.allowDraftReview).toBe(true);expect(props.initialPage.canEdit).toBe(false);expect(props.onConfirm).toBeUndefined();expect(JSON.stringify(props)).not.toContain('secret-cookie');});
it('does not add permission draft review to the independently authorized account screen',async()=>{render(await AccountsPage());const props=JSON.parse(screen.getByTestId('account-props').textContent!);expect(props.allowDraftReview).toBeUndefined();expect(mocks.permissions).not.toHaveBeenCalled();});

it('renders exactly one permissions main, skip target and primary heading with management tools',async()=>{render(await PermissionPage());expect(screen.getAllByRole('main')).toHaveLength(1);expect(document.querySelectorAll('#main')).toHaveLength(1);expect(screen.getAllByRole('heading',{level:1})).toHaveLength(1);expect(screen.getByRole('navigation',{name:'관리 업무'})).toBeTruthy();expect(screen.getByRole('button',{name:'로그아웃'})).toBeTruthy();});
it('keeps the accounts entry single main and heading',async()=>{render(await AccountsPage());expect(screen.getAllByRole('main')).toHaveLength(1);expect(document.querySelectorAll('#main')).toHaveLength(1);expect(screen.getAllByRole('heading',{level:1})).toHaveLength(1);});

it('connects a browser refresh without making the deployed readonly account entry writable',async()=>{render(await AccountsPage());const props=JSON.parse(screen.getByTestId('account-props').textContent!);expect(props.ready).toBe(false);expect(props.initialPage.canEdit).toBe(false);expect(props.onConfirm).toBeUndefined();expect(JSON.stringify(props)).not.toMatch(/secret-cookie|sourceOrigin|restNonce/);});

it('connects the current policy runtime without opening writes or exposing native credentials',async()=>{render(await PermissionPage());const props=JSON.parse(screen.getByTestId('permission-props').textContent!);expect(props.ready).toBe(false);expect(props.allowDraftReview).toBe(true);expect(props.onConfirm).toBeUndefined();expect(JSON.stringify(props)).not.toMatch(/secret-cookie|sourceOrigin|restNonce/);});

it('passes all twelve native menu rows to the developer matrix without changing read-only authority',async()=>{render(await PermissionPage());const props=JSON.parse(screen.getByTestId('permission-props').textContent!);expect(props.initialPage.resources.map((r:{id:string})=>r.id)).toEqual(CLIENT_PERMISSION_RESOURCES);expect(props.initialPage.resources).toHaveLength(12);expect(props.initialPage.canEdit).toBe(false);expect(props.initialPage.resources.slice(-3).map((r:{type:string})=>r.type)).toEqual(['animals','management','management']);});
