import {beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import AdminPage from '../src/app/admin/page';

const h=vi.hoisted(()=>({headers:vi.fn(),session:vi.fn(),workspace:vi.fn(),items:vi.fn(),access:vi.fn()}));
vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('@/server/owned-cms-session-runtime',()=>({ownedCmsSessionRuntime:{resolve:h.session}}));
vi.mock('@/server/cms-postgres-runtime',()=>({cmsPostgresRuntime:()=>({
 legacyCmsReads:{workspace:h.workspace,items:h.items},
 access:{resolve:h.access},
})}));
vi.mock('@/components/authenticated-workspace',()=>({AuthenticatedWorkspace:()=> <p>콘텐츠 작업 화면</p>}));

const animalGrant={actorId:'actor-1',resource:'animals',view:true,fullRead:false,create:false,edit:true,delete:false,publish:false};
beforeEach(()=>{
 vi.clearAllMocks();
 h.headers.mockResolvedValue(new Headers({cookie:'__Host-weact-cms='+'a'.repeat(64)}));
 h.session.mockResolvedValue({actorId:'actor-1'});
 h.workspace.mockResolvedValue({actor:{label:'운영자'},resources:[]});
 h.items.mockResolvedValue({items:[],total:0,page:1,perPage:20,hasMore:false});
 h.access.mockImplementation(async(_actor:string,resource:string)=>resource==='animals'?animalGrant:null);
});

describe('native animal management navigation',()=>{
 it('lets an animal-only actor find the separately granted management section',async()=>{
  render(await AdminPage());
  expect(screen.getByRole('link',{name:'개체관리'}).getAttribute('href')).toBe('/admin/animals');
  expect(screen.queryByText('콘텐츠 작업 화면')).toBeNull();
  expect(h.access).toHaveBeenCalledWith('actor-1','animals');
 });
 it('hides the animal entry if its explicit native grant is denied',async()=>{
  h.access.mockImplementation(async()=>null);
  render(await AdminPage());
  expect(screen.queryByRole('link',{name:'개체관리'})).toBeNull();
 });
 it('hides the entry if a grant belongs to another actor',async()=>{
  h.access.mockImplementation(async(_actor:string,resource:string)=>resource==='animals'?{...animalGrant,actorId:'other-actor'}:null);
  render(await AdminPage());
  expect(screen.queryByRole('link',{name:'개체관리'})).toBeNull();
 });
 it('shows authorized animal management beside the native activity management entry',async()=>{
  render(await AdminPage());
  expect(screen.getByRole('link',{name:'개체관리'})).toBeTruthy();
  expect(screen.getByRole('link',{name:'활동 소식 관리'}).getAttribute('href')).toBe('/admin/owned-drafts');
  expect(h.workspace).toHaveBeenCalledWith('actor-1');
 });
 it('does not check domain grants for anonymous visitors',async()=>{
  h.headers.mockResolvedValueOnce(new Headers());
  render(await AdminPage());
  expect(h.access).not.toHaveBeenCalled();
  expect(screen.queryByRole('link',{name:'개체관리'})).toBeNull();
 });
});
