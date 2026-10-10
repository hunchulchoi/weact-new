import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor} from '@testing-library/react';
import {AuthenticatedWorkspace} from '../src/components/authenticated-workspace';
import type {BulkPublicationOptions,BulkPublicationResult} from '../src/contracts/cms-bulk-publication';
import type {ContentGridProps,CmsResource,ContentSummary} from '../src/contracts/cms';
const h=vi.hoisted(()=>({factory:vi.fn(),run:vi.fn(),retry:vi.fn(),dispose:vi.fn()}));
vi.mock('../src/lib/bulk-publication',()=>({createBulkPublication:h.factory}));
vi.mock('../src/components/content-grid',()=>({ContentGrid:(p:ContentGridProps)=><div><p>현재 목록 {p.resource.id}</p>{p.error&&<p role="alert">{p.error}</p>}<button disabled={p.bulkBusy} onClick={()=>p.onBulkPublication?.('publish',[{id:'wp:1',version:'sha256:'+'a'.repeat(64),title:'비공개 원문 제목',status:'draft'}])}>테스트 일괄 공개</button></div>}));
const resource:CmsResource={id:'stories.rescue',label:'구조 소식',group:'활동',type:'stories',placement:'활동',publicUrl:'/?view=stories',operations:{view:true,edit:true,create:false,delete:false}};
const other={...resource,id:'stories.press',label:'언론 보도'};
const target={id:'wp:1',version:'sha256:'+'a'.repeat(64),title:'비공개 원문 제목',status:'draft' as const};
const row:ContentSummary={...target,source:'wordpress',sourceId:1,publicId:null,resource:resource.id,category:'rescue',author:null,createdAt:null,modifiedAt:null,publishedAt:null,publicUrl:null,operations:resource.operations};
const page={items:[row],total:1,page:1,perPage:20,hasMore:false};
const pending:BulkPublicationResult={rows:[{target,state:'pending'}],halted:false};
const uncertain:BulkPublicationResult={rows:[{target,state:'uncertain'}],halted:false};
const completed:BulkPublicationResult={rows:[{target,state:'succeeded',summary:{...target,status:'publish'}}],halted:false};
let options:BulkPublicationOptions;
beforeEach(()=>{vi.clearAllMocks();window.history.replaceState({},'','/admin');h.factory.mockImplementation((value:BulkPublicationOptions)=>{options=value;return {run:h.run,retry:h.retry,snapshot:()=>pending,dispose:h.dispose};});h.run.mockResolvedValue(completed);h.retry.mockResolvedValue(completed);vi.stubGlobal('fetch',vi.fn(async()=>Response.json(page)));});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
function setup(){return render(<AuthenticatedWorkspace actorLabel="담당자" resources={[resource,other]} initialResourceId={resource.id} initialPage={page}/>);}
it('delegates the exact current page owners and shows the result',async()=>{
 setup();fireEvent.click(screen.getByRole('button',{name:'테스트 일괄 공개'}));await screen.findByText('공개 완료');expect(options.resource).toBe(resource.id);expect(options.targets).toEqual([target]);expect(h.run).toHaveBeenCalledTimes(1);expect(screen.getByRole('button',{name:'테스트 일괄 공개'})).toHaveProperty('disabled',true);
});
it('blocks other menus and logout while a batch is running',async()=>{
 let finish!:(result:BulkPublicationResult)=>void;h.run.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}));setup();fireEvent.click(screen.getByRole('button',{name:'테스트 일괄 공개'}));fireEvent.click(screen.getByRole('button',{name:'언론 보도'}));fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));expect(screen.getByText('현재 목록 stories.rescue')).toBeTruthy();expect(fetch).not.toHaveBeenCalled();await act(async()=>finish(completed));
});
it('retries only the frozen uncertain request and refreshes after dismissal',async()=>{
 h.run.mockResolvedValueOnce(uncertain);setup();fireEvent.click(screen.getByRole('button',{name:'테스트 일괄 공개'}));await screen.findByRole('button',{name:'같은 요청 다시 확인'});fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 확인'}));await screen.findByText('공개 완료');expect(h.retry).toHaveBeenCalledWith('wp:1',expect.any(AbortSignal));expect(h.factory).toHaveBeenCalledTimes(1);fireEvent.click(screen.getByRole('button',{name:'결과 닫기'}));await waitFor(()=>expect(fetch).toHaveBeenCalledTimes(1));expect(h.dispose).toHaveBeenCalled();
});
it('disposes pending work and drops a late private result after a new authority',async()=>{
 let finish!:(result:BulkPublicationResult)=>void;h.run.mockReturnValueOnce(new Promise(resolve=>{finish=resolve;}));const view=setup();fireEvent.click(screen.getByRole('button',{name:'테스트 일괄 공개'}));view.rerender(<AuthenticatedWorkspace actorLabel="새 담당자" resources={[other]} initialResourceId={other.id} initialPage={{...page,items:[]}}/>);expect(h.dispose).toHaveBeenCalled();await act(async()=>{options.onProgress?.(completed);finish(completed);});expect(screen.queryByText(target.title)).toBeNull();expect(screen.queryByText('공개 완료')).toBeNull();expect(screen.getByText('현재 목록 stories.press')).toBeTruthy();
});
it('purges private list and progress after authority denial',async()=>{
 const denied:BulkPublicationResult={rows:[{target,state:'failed',errorCode:'FORBIDDEN'}],halted:true};h.run.mockResolvedValueOnce(denied);setup();fireEvent.click(screen.getByRole('button',{name:'테스트 일괄 공개'}));await screen.findByText('현재 작업 권한이 없습니다. 자료를 다시 확인해 주세요.');expect(screen.queryByText(target.title)).toBeNull();expect(screen.queryByLabelText('일괄 처리 결과')).toBeNull();expect(h.dispose).toHaveBeenCalled();
});
it('does not start publication during Korean composition',()=>{
 setup();fireEvent.compositionStart(screen.getByText('현재 목록 stories.rescue'));fireEvent.click(screen.getByRole('button',{name:'테스트 일괄 공개'}));expect(h.factory).not.toHaveBeenCalled();
});
