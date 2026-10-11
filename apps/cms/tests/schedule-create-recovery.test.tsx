import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen} from '@testing-library/react';
import {ScheduleWorkspace} from '../src/components/ScheduleWorkspace';
import type {SchedulePage,ScheduleRecord,ScheduleSaveInput} from '../src/contracts/schedules';

const page:SchedulePage={items:[],operations:{view:true,create:true,edit:true,stop:true},asOf:'2026-10-10T06:30:00Z'};
function fill(label:string,value:string){fireEvent.change(screen.getByRole('textbox',{name:label}),{target:{value}});}
function setup(initialPage=page){const view=render(<ScheduleWorkspace actorLabel="합성 일정 담당자" initialPage={initialPage}/>);fireEvent.click(screen.getByRole('button',{name:'새 일정'}));fill('일정 제목','처음 생성한 안내');fill('일정 설명','처음 저장한 문구');return view;}
function nativeLedger(){
 const records=new Map<string,ScheduleRecord>();
 const fetcher=vi.fn(async(_url:string,init?:RequestInit)=>{
  const input=JSON.parse(init!.body as string) as ScheduleSaveInput;
  const id=input.id??input.mutationId;
  const existing=records.get(id);
  if(input.id!==null&&existing?.version!==input.version)return Response.json({},{status:409});
  const saved=input.id===null&&existing?existing:{title:input.title,description:input.description,startsAt:input.startsAt,endsAt:input.endsAt,location:input.location,detailsUrl:input.detailsUrl,publication:input.publication,id,version:input.version===null?1:input.version+1,updatedAt:page.asOf};
  records.set(id,saved);
  // The synthetic writer committed the first create; its response was lost.
  return fetcher.mock.calls.length===1?Response.json({},{status:503}):Response.json(saved);
 });
 vi.stubGlobal('fetch',fetcher);return {records,fetcher};
}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});
describe('recovering a schedule creation whose response was lost',()=>{
 it('keeps local edits without sending a second create UUID before resolving the original creation',async()=>{
  const {records,fetcher}=nativeLedger();setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');
  expect(records.size).toBe(1);fill('일정 설명','응답 유실 후 수정한 문구');
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));});
  expect(fetcher).toHaveBeenCalledTimes(1);expect(records.size).toBe(1);
  expect(screen.getByRole('textbox',{name:'일정 설명'})).toHaveProperty('value','응답 유실 후 수정한 문구');
 });
 it('retains the original retry after local edits, then binds the same created owner without losing those edits',async()=>{
  const {records,fetcher}=nativeLedger();setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');
  const original=fetcher.mock.calls[0]![1]!.body;fill('일정 설명','응답 유실 후 수정한 문구');
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));});
  expect(fetcher).toHaveBeenCalledTimes(2);expect(fetcher.mock.calls[1]![1]!.body).toBe(original);expect(records.size).toBe(1);
  expect(screen.getByText('기록 버전 1')).toBeTruthy();expect(screen.getByRole('textbox',{name:'일정 설명'})).toHaveProperty('value','응답 유실 후 수정한 문구');
  expect(screen.queryByRole('button',{name:'같은 요청 다시 시도'})).toBeNull();
 });
 it('updates the recovered ID/version with a new mutation only after the next explicit save',async()=>{
  const {records,fetcher}=nativeLedger();setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');
  const first=JSON.parse(fetcher.mock.calls[0]![1]!.body as string) as ScheduleSaveInput;
  fill('일정 제목','  유지할 새 제목  ');fill('일정 설명','유지할 새 문구\n두 번째 줄');
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));});
  expect(fetcher).toHaveBeenCalledTimes(2);expect(screen.getByRole('textbox',{name:'일정 제목'})).toHaveProperty('value','  유지할 새 제목  ');
  expect(screen.getByRole('status').textContent).toContain('수정한 입력은 아직 저장하지 않았습니다.');
  fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByText('기록 버전 2');
  const update=JSON.parse(fetcher.mock.calls[2]![1]!.body as string) as ScheduleSaveInput;
  expect(update).toMatchObject({id:first.mutationId,version:1,title:'유지할 새 제목',description:'유지할 새 문구\n두 번째 줄',publication:'draft'});
  expect(update.mutationId).not.toBe(first.mutationId);expect(records.size).toBe(1);expect(records.get(first.mutationId)?.version).toBe(2);
 });
 it('can resolve the old valid request even when later local input is temporarily invalid',async()=>{
  const {fetcher}=nativeLedger();setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');
  fill('일정 제목','');fill('자세히 보기 링크 (선택)','javascript:bad');
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));});
  expect(fetcher).toHaveBeenCalledTimes(2);expect(screen.getByText('기록 버전 1')).toBeTruthy();
  expect(screen.getByRole('textbox',{name:'일정 제목'})).toHaveProperty('value','');expect(screen.getByRole('textbox',{name:'자세히 보기 링크 (선택)'})).toHaveProperty('value','javascript:bad');
  fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('replays an enabled creation exactly instead of switching its publication to draft',async()=>{
  const {fetcher}=nativeLedger();setup();fireEvent.change(screen.getByLabelText('시작 일시'),{target:{value:'2026-10-12T12:00'}});fireEvent.change(screen.getByLabelText('종료 일시'),{target:{value:'2026-10-13T12:00'}});
  fireEvent.click(screen.getByRole('button',{name:'사용 상태로 저장'}));await screen.findByRole('alert');fill('일정 설명','새 문구');
  expect(screen.getByRole('button',{name:'초안 저장'})).toHaveProperty('disabled',true);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));});
  expect(fetcher.mock.calls[1]![1]!.body).toBe(fetcher.mock.calls[0]![1]!.body);expect(JSON.parse(fetcher.mock.calls[1]![1]!.body as string).publication).toBe('enabled');
 });
 it('does not discard the unresolved request through the local list action',async()=>{
  const {fetcher}=nativeLedger();setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');fill('일정 설명','수정 입력');
  const confirm=vi.spyOn(window,'confirm').mockReturnValue(true);fireEvent.click(screen.getByRole('button',{name:'목록으로'}));
  expect(confirm).not.toHaveBeenCalled();expect(screen.getByRole('textbox',{name:'일정 설명'})).toHaveProperty('value','수정 입력');expect(screen.getByRole('button',{name:'같은 요청 다시 시도'})).toBeTruthy();expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('keeps the original UUID and edited draft through another uncertain response',async()=>{
  const {records,fetcher}=nativeLedger();setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');fill('일정 설명','보존할 설명');
  const original=fetcher.mock.calls[0]![1]!.body;
  fetcher.mockImplementationOnce(async()=>Response.json({},{status:503}));
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));});
  expect(screen.getByRole('textbox',{name:'일정 설명'})).toHaveProperty('value','보존할 설명');expect(screen.getByRole('button',{name:'초안 저장'})).toHaveProperty('disabled',true);
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));});
  expect(fetcher.mock.calls[1]![1]!.body).toBe(original);expect(fetcher.mock.calls[2]![1]!.body).toBe(original);expect(records.size).toBe(1);expect(screen.getByText('기록 버전 1')).toBeTruthy();
 });
 it('refuses a mismatched creation receipt without replacing the raw draft or unlocking a second create',async()=>{
  const {records,fetcher}=nativeLedger();setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');fill('일정 설명','수정한 비공개 설명');
  const original=JSON.parse(fetcher.mock.calls[0]![1]!.body as string) as ScheduleSaveInput;
  fetcher.mockImplementationOnce(async()=>Response.json({...original,id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',version:1,updatedAt:page.asOf}));
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));});
  expect(screen.queryByText('기록 버전 1')).toBeNull();expect(screen.getByRole('textbox',{name:'일정 설명'})).toHaveProperty('value','수정한 비공개 설명');expect(screen.getByRole('button',{name:'같은 요청 다시 시도'})).toBeTruthy();expect(screen.getByRole('button',{name:'초안 저장'})).toHaveProperty('disabled',true);expect(records.size).toBe(1);
 });
 it.each(['actor','source','permission'] as const)('wipes unresolved private input on %s replacement',async(change)=>{
  const {fetcher}=nativeLedger();const view=setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');fill('일정 설명','이전 담당자 입력');
  view.rerender(<ScheduleWorkspace actorLabel={change==='actor'?'다른 담당자':'합성 일정 담당자'} initialPage={change==='actor'?page:{...page,operations:{view:true,create:change!=='permission',edit:change!=='permission',stop:change!=='permission'}}}/>);
  expect(screen.queryByRole('textbox')).toBeNull();expect(screen.queryByRole('button',{name:'같은 요청 다시 시도'})).toBeNull();expect(document.body.textContent).not.toContain('이전 담당자 입력');expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it.each([401,403])('removes local input if recovery loses authority with %s',async(status)=>{
  const {fetcher}=nativeLedger();setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');fill('일정 설명','보존 중인 비공개 문구');
  fetcher.mockImplementationOnce(async()=>Response.json({secret:'PRIVATE_TOKEN'},{status}));fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));
  await screen.findByText(status===401?'로그인이 필요합니다.':'일정을 열람하거나 관리할 권한이 없습니다.');expect(screen.queryByRole('textbox')).toBeNull();expect(document.body.textContent).not.toContain('보존 중인 비공개 문구');expect(document.body.textContent).not.toContain('PRIVATE_TOKEN');
 });
 it('keeps explicit conflict handling when the original creation cannot be replayed',async()=>{
  const {fetcher}=nativeLedger();setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');fill('일정 설명','충돌 때 유지할 문구');
  fetcher.mockImplementationOnce(async()=>Response.json({},{status:409}));fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));
  await screen.findByText('일정이 변경되었습니다. 최신 일정과 비교한 뒤 내 입력을 유지하여 다시 편집할 수 있습니다.');expect(screen.getByRole('textbox',{name:'일정 설명'})).toHaveProperty('value','충돌 때 유지할 문구');expect(screen.getByRole('button',{name:'초안 저장'})).toHaveProperty('disabled',true);expect(screen.queryByRole('button',{name:'같은 요청 다시 시도'})).toBeNull();expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('retains exact request identity through IME, inert and duplicate retry attempts',async()=>{
  const {fetcher}=nativeLedger();const view=setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');fill('일정 설명','수정한 문구');
  const input=screen.getByRole('textbox',{name:'일정 설명'});fireEvent.compositionStart(input);fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));expect(fetcher).toHaveBeenCalledTimes(1);fireEvent.compositionEnd(input);
  view.container.setAttribute('inert','');fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));expect(fetcher).toHaveBeenCalledTimes(1);view.container.removeAttribute('inert');
  let resolve!:(value:Response)=>void;fetcher.mockImplementationOnce(()=>new Promise<Response>(r=>{resolve=r;}));fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));expect(fetcher).toHaveBeenCalledTimes(2);
  const inputPayload=JSON.parse(fetcher.mock.calls[0]![1]!.body as string) as ScheduleSaveInput;await act(async()=>resolve(Response.json({...inputPayload,id:inputPayload.mutationId,version:1,updatedAt:page.asOf})));
  expect(screen.getByText('기록 버전 1')).toBeTruthy();expect(screen.getByRole('textbox',{name:'일정 설명'})).toHaveProperty('value','수정한 문구');
 });
 it('keeps create-only authorization after recovery without granting edit of the new record',async()=>{
  const {fetcher}=nativeLedger();setup({...page,operations:{view:true,create:true,edit:false,stop:false}});fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');fill('일정 설명','나중 문구');
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));});expect(screen.getByRole('textbox',{name:'일정 설명'})).toHaveProperty('value','나중 문구');expect(screen.getByRole('textbox',{name:'일정 설명'})).toHaveProperty('readOnly',true);expect(screen.queryByRole('button',{name:'초안 저장'})).toBeNull();expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it('replays the original UUID after a 45 second timeout and ignores its late successful response',async()=>{
  vi.useFakeTimers();let late!:(value:Response)=>void;const fetcher=vi.fn((_url:string,_init?:RequestInit)=>new Promise<Response>(r=>{late=r;}));vi.stubGlobal('fetch',fetcher);setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));
  await act(async()=>{await vi.advanceTimersByTimeAsync(45000);});expect(screen.getByRole('alert')).toBeTruthy();fill('일정 설명','시간 초과 뒤 수정');
  const original=JSON.parse(fetcher.mock.calls[0]![1]!.body as string) as ScheduleSaveInput;
  fetcher.mockImplementationOnce(async()=>Response.json({...original,id:original.mutationId,version:1,updatedAt:page.asOf}));await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));});
  await act(async()=>late(Response.json({...original,id:original.mutationId,version:1,updatedAt:page.asOf})));expect(fetcher.mock.calls[1]![1]!.body).toBe(fetcher.mock.calls[0]![1]!.body);expect(screen.getByRole('textbox',{name:'일정 설명'})).toHaveProperty('value','시간 초과 뒤 수정');expect(screen.getByText('기록 버전 1')).toBeTruthy();
 });
 it.each(['actor','unmount'] as const)('ignores an in-flight recovery after %s removes its current scope',async(replacement)=>{
  const {fetcher}=nativeLedger();const view=setup();fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');fill('일정 설명','지워야 하는 비공개 문구');
  let resolve!:(response:Response)=>void;fetcher.mockImplementationOnce(()=>new Promise<Response>(r=>{resolve=r;}));fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));
  const signal=fetcher.mock.calls[1]![1]!.signal!;const original=JSON.parse(fetcher.mock.calls[0]![1]!.body as string) as ScheduleSaveInput;
  if(replacement==='unmount')view.unmount();else view.rerender(<ScheduleWorkspace actorLabel="다른 담당자" initialPage={page}/>);
  expect(signal.aborted).toBe(true);await act(async()=>resolve(Response.json({...original,id:original.mutationId,version:1,updatedAt:page.asOf})));
  expect(screen.queryByRole('textbox')).toBeNull();expect(screen.queryByText('기록 버전 1')).toBeNull();expect(document.body.textContent).not.toContain('지워야 하는 비공개 문구');expect(fetcher).toHaveBeenCalledTimes(2);
 });

 it('preserves raw location, link and a multi-year period until an explicit update, then restores the calendar flow',async()=>{
  const {records,fetcher}=nativeLedger();setup();
  fireEvent.change(screen.getByLabelText('시작 일시'),{target:{value:'2026-10-12T12:00'}});
  fireEvent.change(screen.getByLabelText('종료 일시'),{target:{value:'2028-10-12T12:00'}});
  fill('장소 (선택)','처음 장소');fill('자세히 보기 링크 (선택)','/events?original=1');
  fireEvent.click(screen.getByRole('button',{name:'사용 상태로 저장'}));await screen.findByRole('alert');
  const original=JSON.parse(fetcher.mock.calls[0]![1]!.body as string) as ScheduleSaveInput;
  expect(original).toMatchObject({startsAt:'2026-10-12T03:00:00Z',endsAt:'2028-10-12T03:00:00Z',publication:'enabled'});
  fill('장소 (선택)','  수정 장소  ');fill('자세히 보기 링크 (선택)','https://example.org/events?updated=1');
  fireEvent.change(screen.getByLabelText('종료 일시'),{target:{value:'2029-10-12T12:00'}});
  await act(async()=>{fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));});
  expect(fetcher.mock.calls[1]![1]!.body).toBe(fetcher.mock.calls[0]![1]!.body);
  expect(screen.getByRole('textbox',{name:'장소 (선택)'})).toHaveProperty('value','  수정 장소  ');
  expect(screen.getByLabelText('종료 일시')).toHaveProperty('value','2029-10-12T12:00');
  fireEvent.click(screen.getByRole('button',{name:'사용 상태로 저장'}));await screen.findByText('기록 버전 2');
  const update=JSON.parse(fetcher.mock.calls[2]![1]!.body as string) as ScheduleSaveInput;
  expect(update).toMatchObject({id:original.mutationId,version:1,endsAt:'2029-10-12T03:00:00Z',location:'수정 장소',detailsUrl:'https://example.org/events?updated=1',publication:'enabled'});
  expect(records.size).toBe(1);expect(update.mutationId).not.toBe(original.mutationId);
  fetcher.mockImplementationOnce(async()=>Response.json({...page,items:[records.get(original.mutationId)!]}));
  fireEvent.click(screen.getByRole('button',{name:'목록으로'}));await screen.findByRole('button',{name:'달력 보기'});
  fireEvent.click(screen.getByRole('button',{name:'달력 보기'}));expect(screen.getByRole('button',{name:'달력 보기'})).toHaveProperty('ariaPressed','true');
  expect(fetcher).toHaveBeenCalledTimes(4);expect(fetcher.mock.calls[3]![0]).toBe('/api/cms/schedules');expect(fetcher.mock.calls[3]![1]!.method).toBe('GET');
 });

});
