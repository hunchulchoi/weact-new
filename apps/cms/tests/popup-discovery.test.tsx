import {beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AdminPage from '../src/app/admin/page';

const h=vi.hoisted(()=>({headers:vi.fn(),session:vi.fn(),workspace:vi.fn(),items:vi.fn(),detail:vi.fn(),access:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('@/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:h.session}}));
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({
 legacyCmsReads:{workspace:h.workspace,items:h.items,detail:h.detail},
 access:{resolve:h.access},
})}));
vi.mock('../src/components/authenticated-workspace',()=>({AuthenticatedWorkspace:()=> <p>콘텐츠 작업 화면</p>}));

const grant={actorId:'actor-1',resource:'popups',view:true,fullRead:true,create:false,edit:true,delete:false,publish:false};
beforeEach(()=>{
 vi.clearAllMocks();
 h.headers.mockResolvedValue(new Headers({cookie:'__Host-weact-cms='+'a'.repeat(64)}));
 h.session.mockResolvedValue({actorId:'actor-1'});
 h.workspace.mockResolvedValue({actor:{label:'운영자'},resources:[]});
 h.items.mockResolvedValue({items:[],total:0,page:1,perPage:20,hasMore:false});
 h.access.mockImplementation(async(_actor:string,resource:string)=>resource==='popups'?grant:null);
});

describe('native popup menu discovery',()=>{
 it('offers a popup-only actor the permitted menu using the current Next session',async()=>{
  render(await AdminPage());
  expect(screen.getByRole('link',{name:'팝업 관리'}).getAttribute('href')).toBe('/admin/popups');
  expect(screen.queryByText('콘텐츠 작업 화면')).toBeNull();
  expect(JSON.stringify(document.body.innerHTML)).not.toMatch(/a{32,}/);
  expect(h.access).toHaveBeenCalledWith('actor-1','popups');
 });
 it('hides the popup entry when the native grant is denied',async()=>{
  h.access.mockResolvedValueOnce(null);
  render(await AdminPage());
  expect(screen.queryByRole('link',{name:'팝업 관리'})).toBeNull();
 });
 it('hides the popup entry when the grant belongs to another actor',async()=>{
  h.access.mockResolvedValueOnce({...grant,actorId:'other-actor'});
  render(await AdminPage());
  expect(screen.queryByRole('link',{name:'팝업 관리'})).toBeNull();
 });
 it('shows an authorized popup alongside the existing content workspace',async()=>{
  h.workspace.mockResolvedValueOnce({actor:{label:'운영자'},resources:[{id:'stories.rescue',operations:{view:true}}]});
  render(await AdminPage());
  expect(screen.getByRole('link',{name:'팝업 관리'})).toBeTruthy();
  expect(screen.getByText('콘텐츠 작업 화면')).toBeTruthy();
 });
 it('does not probe popup authority for anonymous users',async()=>{
  h.headers.mockResolvedValueOnce(new Headers());
  render(await AdminPage());
  expect(h.access).not.toHaveBeenCalled();
  expect(screen.queryByRole('link',{name:'팝업 관리'})).toBeNull();
 });
});
