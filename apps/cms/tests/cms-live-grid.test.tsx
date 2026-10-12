import {afterEach,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {CmsRemoteDataGrid} from '@/components/CmsRemoteDataGrid';
import {CmsLiveFilters} from '@/components/CmsLiveFilters';
const navigation=vi.hoisted(()=>({replace:vi.fn()}));vi.mock('next/navigation',()=>({useRouter:()=>navigation}));
const columns=[{accessorKey:'title',header:'제목'},{accessorKey:'updatedAt',header:'수정일'}];
const initial=[{id:'one',title:'서버 초기 목록',updatedAt:'2026-10-12T00:00:00Z'}];
function parse(v:unknown){return v as typeof initial[number];}
afterEach(()=>{vi.unstubAllGlobals();vi.clearAllMocks();});
it('sends sorting and status to the server and renders its order, including returning to defaults',async()=>{
 const fetcher=vi.fn(async(_url:string)=>Response.json({items:[{...initial[0],title:'서버 조회 결과'}],total:1,page:1,perPage:20,hasMore:false}));vi.stubGlobal('fetch',fetcher);
 render(<CmsRemoteDataGrid resource="popups" data={initial} columns={columns} getRowId={r=>r.id} parseRow={parse} statusOptions={[{value:'draft',label:'초안'}]} label="테스트 목록" emptyMessage="없음"/>);
 fireEvent.click(screen.getByRole('button',{name:/제목/}));await screen.findByText('서버 조회 결과');expect(fetcher.mock.calls[0]?.[0]).toContain('sort=title_asc');
 fireEvent.change(screen.getByLabelText('상태 필터'),{target:{value:'draft'}});await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(2));expect(fetcher.mock.calls[1]?.[0]).toContain('status=draft');
 fireEvent.change(screen.getByLabelText('상태 필터'),{target:{value:'all'}});fireEvent.change(screen.getByLabelText('정렬'),{target:{value:'updated_desc'}});await waitFor(()=>expect(fetcher.mock.calls.at(-1)?.[0]).toContain('sort=updated_desc'));
});
it('debounces live searches and refuses a stale response after a newer query',async()=>{
 let resolveOld!:(r:Response)=>void;const fetcher=vi.fn(async(url:string)=>url.includes('q=old')?await new Promise<Response>(resolve=>{resolveOld=resolve;}):Response.json({items:[{...initial[0],title:'최신 서버 결과'}],total:1,page:1,perPage:20,hasMore:false}));vi.stubGlobal('fetch',fetcher);
 render(<CmsRemoteDataGrid resource="popups" data={initial} columns={columns} getRowId={r=>r.id} parseRow={parse} statusOptions={[]} label="테스트 목록" emptyMessage="없음"/>);
 fireEvent.change(screen.getByLabelText('검색어'),{target:{value:'old'}});await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(1));fireEvent.change(screen.getByLabelText('검색어'),{target:{value:'new'}});await screen.findByText('최신 서버 결과');resolveOld(Response.json({items:[{...initial[0],title:'오래된 결과'}],total:1,page:1,perPage:20,hasMore:false}));await new Promise(r=>setTimeout(r,0));expect(screen.queryByText('오래된 결과')).toBeNull();
});
it('clears the table when the server denies current authority',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>new Response('{}',{status:401})));render(<CmsRemoteDataGrid resource="popups" data={initial} columns={columns} getRowId={r=>r.id} parseRow={parse} statusOptions={[]} label="테스트 목록" emptyMessage="없음"/>);fireEvent.click(screen.getByRole('button',{name:/제목/}));await screen.findAllByText('로그인이 필요합니다.');expect(screen.queryByText('서버 초기 목록')).toBeNull();});
it('uses live GET navigation for server search and filter and resets pagination',async()=>{render(<CmsLiveFilters action="/admin/content" hidden={{resource:'stories.rescue',page:'3'}} fields={[{name:'q',label:'검색어',value:''},{name:'status',label:'상태',value:'all',options:[{value:'all',label:'전체'},{value:'publish',label:'공개'}]}]}/>);fireEvent.change(screen.getByLabelText('검색어'),{target:{value:'구조'}});await waitFor(()=>expect(navigation.replace).toHaveBeenCalled());expect(navigation.replace.mock.calls[0]?.[0]).toContain('q=%EA%B5%AC%EC%A1%B0');expect(navigation.replace.mock.calls[0]?.[0]).not.toContain('page=');fireEvent.change(screen.getByLabelText('상태'),{target:{value:'publish'}});await waitFor(()=>expect(navigation.replace.mock.calls.at(-1)?.[0]).toContain('status=publish'));});
