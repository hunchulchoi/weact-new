import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AdminPage from '../src/app/admin/page';
import {CmsSourceError} from '../src/server/wordpress-source';
const h=vi.hoisted(()=>({authenticate:vi.fn(),workspace:vi.fn(),items:vi.fn(),detail:vi.fn(),headers:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('../src/server/config',()=>({loadConfig:()=>({sourceOrigin:'https://weact-new.devfor.link',publicOrigin:'https://weact-new.devfor.link'})}));
vi.mock('../src/server/wordpress-source',async original=>({...await original<typeof import('../src/server/wordpress-source')>(),WordPressSource:class{authenticate=h.authenticate;workspace=h.workspace;items=h.items;detail=h.detail;}}));
vi.mock('../src/server/animal-source',()=>({AnimalSource:class{authenticate=()=>Promise.reject(new Error('Unavailable'));}}));
vi.mock('../src/server/popup-source',()=>({PopupSource:class{authenticate=()=>Promise.reject(new Error('Unavailable'));}}));
vi.mock('../src/server/schedule-source',()=>({ScheduleSource:class{authenticate=()=>Promise.reject(new Error('Unavailable'));}}));
vi.mock('../src/components/authenticated-workspace',()=>({AuthenticatedWorkspace:(props:Record<string,unknown>)=><div data-testid="grid-props">{JSON.stringify(props)}</div>}));
const cookie='wordpress_logged_in_'+'a'.repeat(32)+'=grid-private-cookie';
const session={actorId:7,cookie,restNonce:'nonce12345',expiresAt:Date.now()+60000};
const resources=[{id:'stories.rescue',label:'구조 소식',group:'우리의 활동',type:'stories',placement:'구조 소식',publicUrl:null,operations:{view:true,create:false,edit:false,delete:false}}];
const page={items:[],page:2,perPage:20,total:0,hasMore:false};
beforeEach(()=>{vi.clearAllMocks();h.headers.mockResolvedValue(new Headers({cookie}));h.authenticate.mockResolvedValue(session);h.workspace.mockResolvedValue({actor:{id:7,label:'담당자'},resources});h.items.mockResolvedValue(page);h.detail.mockResolvedValue({id:'wp:17',resource:'stories.rescue',title:'원천 자료'});});
afterEach(()=>{vi.restoreAllMocks();});
describe('CMS grid server query restore',()=>{
 it('uses URL filters/page for the initial source read and client state',async()=>{const query={resource:'stories.rescue',q:' 보호 🐕 ',status:'private',sort:'title_asc',page:'2'};const tree=await AdminPage({searchParams:Promise.resolve(query)});render(tree);expect(h.items).toHaveBeenCalledWith(session,{resource:'stories.rescue',page:2,perPage:20,q:query.q,status:'private',sort:'title_asc'});const props=JSON.parse(screen.getByTestId('grid-props').textContent!);expect(props.initialFilters).toEqual({q:query.q,status:'private',sort:'title_asc'});expect(props.initialPageNumber).toBe(2);expect(JSON.stringify(tree)).not.toMatch(/grid-private-cookie|nonce12345/);});
 it('keeps query state while loading a permitted deep-linked native document',async()=>{render(await AdminPage({searchParams:Promise.resolve({resource:'stories.rescue',id:'wp:17',q:'구조',status:'draft',sort:'modified_asc',page:'4'})}));expect(h.items).not.toHaveBeenCalled();expect(h.detail).toHaveBeenCalledWith(session,'stories.rescue','wp:17');const props=JSON.parse(screen.getByTestId('grid-props').textContent!);expect(props.initialDocument.id).toBe('wp:17');expect(props.initialFilters).toEqual({q:'구조',status:'draft',sort:'modified_asc'});expect(props.initialPageNumber).toBe(4);});
 it.each([{page:'0'},{page:'01'},{sort:'unsafe'},{status:'unsafe'},{q:'x'.repeat(401)},{resource:'stories.rescue',page:['1','2']},{secret:'private'}])('rejects malformed state without reading rows or documents %j',async(query)=>{render(await AdminPage({searchParams:Promise.resolve(query)}));expect(h.items).not.toHaveBeenCalled();expect(h.detail).not.toHaveBeenCalled();expect(screen.queryByTestId('grid-props')).toBeNull();});
 it('rejects a known but denied resource without falling back to another menu',async()=>{render(await AdminPage({searchParams:Promise.resolve({resource:'stories.press',page:'2',q:'기록'})}));expect(h.items).not.toHaveBeenCalled();expect(h.detail).not.toHaveBeenCalled();expect(screen.queryByTestId('grid-props')).toBeNull();});
 it('does not read private rows for a revoked native session',async()=>{h.authenticate.mockRejectedValueOnce(new CmsSourceError('AUTH_REQUIRED',401));render(await AdminPage({searchParams:Promise.resolve({q:'보호',page:'2'})}));expect(h.items).not.toHaveBeenCalled();expect(h.detail).not.toHaveBeenCalled();expect(screen.queryByTestId('grid-props')).toBeNull();});
});

// These fixtures grant no client-management authority; keep unit tests offline.
vi.mock('../src/server/client-accounts-source',()=>({ClientAccountsSource:class{load=()=>Promise.reject(new Error('No accounts authority in this fixture'));}}));
vi.mock('../src/server/client-permissions-source',()=>({ClientPermissionsSource:class{load=()=>Promise.reject(new Error('No policy authority in this fixture'));}}));

// This fixture grants no board presentation authority; keep it offline.
vi.mock('@/server/board-layout-source',()=>({BoardLayoutSource:class{read=()=>Promise.reject(new Error('No board authority in this fixture'));}}));
