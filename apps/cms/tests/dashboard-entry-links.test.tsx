import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AnimalPage from '../src/app/admin/animals/page';
import AdminPage from '../src/app/admin/page';
import {EMPTY_ANIMAL_FILTERS} from '../src/contracts/domain-animals';
const h=vi.hoisted(()=>({headers:vi.fn(),animalAuth:vi.fn(),list:vi.fn(),cmsAuth:vi.fn(),workspace:vi.fn(),items:vi.fn(),detail:vi.fn()}));
vi.mock('../src/server/popup-source',()=>({PopupSource:class{async authenticate(){throw new Error('No popup authority in this fixture');}}}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('../src/server/config',()=>({loadConfig:()=>({sourceOrigin:'https://weact-new.devfor.link',publicOrigin:'https://weact-new.devfor.link'})}));
vi.mock('../src/server/animal-source',()=>({AnimalSource:class{authenticate=h.animalAuth;list=h.list;}}));
vi.mock('../src/server/wordpress-source',async original=>{const real=await original<typeof import('../src/server/wordpress-source')>();return {...real,WordPressSource:class{authenticate=h.cmsAuth;workspace=h.workspace;items=h.items;detail=h.detail;}};});
vi.mock('../src/components/authenticated-workspace',()=>({AuthenticatedWorkspace:(props:Record<string,unknown>)=><div data-testid="content-props">{JSON.stringify(props)}</div>}));
const cookie='wordpress_logged_in_'+'a'.repeat(32)+'=signed-private-cookie';
const session={actorId:9,cookie,restNonce:'nonce12345',expiresAt:Date.now()+60000};
const resource={id:'stories.press',label:'언론 보도',type:'stories',group:'소식',placement:'활동 소식',publicUrl:null,operations:{view:true,edit:false,create:false,delete:false}};
beforeEach(()=>{h.headers.mockResolvedValue(new Headers({cookie}));h.animalAuth.mockResolvedValue({session,actorLabel:'담당자'});h.cmsAuth.mockResolvedValue(session);h.workspace.mockResolvedValue({actor:{id:9,label:'담당자'},resources:[resource]});h.list.mockResolvedValue({items:[],total:0,offset:0,limit:24,hasMore:false});h.items.mockResolvedValue({items:[],total:0,page:1,perPage:20,hasMore:false});h.detail.mockResolvedValue({id:'wp:17',resource:'stories.press',title:'최근 글'});});
afterEach(()=>{vi.clearAllMocks();vi.restoreAllMocks();});
describe('server-authorized dashboard drilldowns',()=>{
 it('loads the adopted list and preserves the dropdown selection',async()=>{
  const tree=await AnimalPage({searchParams:Promise.resolve({adoption:'adopted'})});render(tree);
  expect(h.list).toHaveBeenCalledWith(session,{...EMPTY_ANIMAL_FILTERS,adoption:'adopted'});
  expect((screen.getByRole('combobox',{name:'입양 상태'}) as HTMLSelectElement).value).toBe('adopted');
  expect(screen.getByRole('link',{name:'대시보드'}).getAttribute('href')).toBe('/admin/dashboard');
 });
 it('does not query an invalid or duplicate animal filter',async()=>{render(await AnimalPage({searchParams:Promise.resolve({adoption:['adopted','available']})}));expect(h.list).not.toHaveBeenCalled();});
 it('reads the recent post only through the authenticated allowed resource',async()=>{
  const tree=await AdminPage({searchParams:Promise.resolve({resource:'stories.press',id:'wp:17'})});render(tree);
  expect(h.detail).toHaveBeenCalledWith(session,'stories.press','wp:17');expect(h.items).not.toHaveBeenCalled();
  const props=JSON.parse(screen.getByTestId('content-props').textContent!);expect(props.initialDocument).toEqual({id:'wp:17',resource:'stories.press',title:'최근 글'});expect(props.initialResourceId).toBe('stories.press');
  expect(JSON.stringify(tree)).not.toContain('signed-private-cookie');expect(JSON.stringify(tree)).not.toContain('nonce12345');
 });
 it('rejects resource tampering without requesting its detail or count',async()=>{render(await AdminPage({searchParams:Promise.resolve({resource:'stories.rescue',id:'wp:17'})}));expect(h.detail).not.toHaveBeenCalled();expect(h.items).not.toHaveBeenCalled();expect(screen.queryByTestId('content-props')).toBeNull();});
 it('rejects duplicate post identities without reading data',async()=>{render(await AdminPage({searchParams:Promise.resolve({resource:'stories.press',id:['wp:17','wp:18']})}));expect(h.detail).not.toHaveBeenCalled();expect(h.items).not.toHaveBeenCalled();});
});

vi.mock('../src/server/schedule-source',()=>({ScheduleSource:class{authenticate=()=>Promise.reject(new Error('Unavailable'));}}));

// These fixtures grant no client-management authority; keep unit tests offline.
vi.mock('../src/server/client-accounts-source',()=>({ClientAccountsSource:class{load=()=>Promise.reject(new Error('No accounts authority in this fixture'));}}));
vi.mock('../src/server/client-permissions-source',()=>({ClientPermissionsSource:class{load=()=>Promise.reject(new Error('No policy authority in this fixture'));}}));

// This fixture grants no board presentation authority; keep it offline.
vi.mock('@/server/board-layout-source',()=>({BoardLayoutSource:class{read=()=>Promise.reject(new Error('No board authority in this fixture'));}}));
