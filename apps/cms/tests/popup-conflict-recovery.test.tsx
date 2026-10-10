import {afterEach,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,within} from '@testing-library/react';
import {PopupWorkspace} from '../src/components/PopupWorkspace';
import type {PopupPage,PopupRecord} from '../src/contracts/popups';
const id='12345678-1234-4234-8234-123456789012';
const old:PopupRecord={id,version:3,title:'원래 행사',message:'원래 설명',startsAt:'2026-10-10T00:00:00Z',endsAt:'2026-10-10T12:00:00Z',buttonLabel:'원래 버튼',buttonUrl:'/join',publication:'enabled',updatedAt:'2026-10-10T06:00:00Z'};
const page:PopupPage={items:[old],operations:{view:true,create:true,edit:true,stop:true},asOf:'2026-10-10T06:30:00Z'};
const latest:PopupRecord={...old,version:5,title:'서버 최신 행사',message:'서버 최신 설명\n둘째 줄',buttonLabel:'서버 버튼',buttonUrl:'/latest',publication:'stopped',updatedAt:'2026-10-10T07:00:00Z'};
const latestPage:PopupPage={...page,items:[latest],asOf:'2026-10-10T07:30:00Z'};
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});
async function conflicted(response:()=>Promise<Response>=async()=>Response.json(latestPage)){
 const calls:{path:string;init:RequestInit}[]=[];const fetcher=vi.fn(async(path:string,init?:RequestInit)=>{calls.push({path,init:init!});if(path==='/api/cms/popups')return response();if(calls.filter(call=>call.path.endsWith('/save')).length===1)return Response.json({secret:'PRIVATE'},{status:409});const input=JSON.parse(init!.body as string);return Response.json({...input,id,version:input.version+1,updatedAt:latest.updatedAt});});vi.stubGlobal('fetch',fetcher);
 const view=render(<PopupWorkspace actorLabel="운영자" initialPage={page}/>);fireEvent.click(screen.getByRole('button',{name:'원래 행사 편집'}));fireEvent.change(screen.getByLabelText('팝업 제목'),{target:{value:'내 입력 행사'}});fireEvent.change(screen.getByLabelText('안내 문구'),{target:{value:'내 설명\n  <literal>\t'}});fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');return {view,calls,fetcher};
}
const compare=()=>fireEvent.click(screen.getByRole('button',{name:'최신 팝업과 비교'}));
it('compares authoritative same-owner latest fields without saving and explicitly rebases the unchanged raw draft',async()=>{
 const {calls}=await conflicted();fireEvent.change(screen.getByLabelText('노출 시작 일시'),{target:{value:'2026-11-10T09:05:07'}});fireEvent.change(screen.getByLabelText('노출 종료 일시'),{target:{value:'2026-11-11T09:06:08'}});fireEvent.change(screen.getByLabelText('버튼 이름 (선택)'),{target:{value:'  내 버튼  '}});fireEvent.change(screen.getByLabelText('버튼 링크 (선택)'),{target:{value:'/my-path?q=1#here'}});compare();const panel=await screen.findByRole('region',{name:'최신 팝업과 내 입력 비교'});expect(calls.map(call=>call.path)).toEqual(['/api/cms/popups/save','/api/cms/popups']);expect(calls[1]!.init).toMatchObject({method:'GET',credentials:'same-origin',cache:'no-store',redirect:'error'});expect(within(panel).getByText('서버 최신 행사')).toBeTruthy();expect(within(panel).getByText((_,element)=>element?.tagName==='P'&&element.textContent===latest.message)).toBeTruthy();expect(panel.querySelector('literal')).toBeNull();expect(within(panel).getByText('중단')).toBeTruthy();
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(true);fireEvent.click(within(panel).getByRole('button',{name:'내 입력을 유지하여 다시 편집'}));expect(confirm).toHaveBeenCalledTimes(1);expect(calls).toHaveLength(2);expect(screen.getByLabelText('팝업 제목')).toHaveProperty('value','내 입력 행사');expect(screen.getByLabelText('안내 문구')).toHaveProperty('value','내 설명\n  <literal>\t');expect(screen.getByText('기록 버전 5')).toBeTruthy();expect(screen.getByLabelText('팝업 제목')).toBe(document.activeElement);
 expect(screen.getByLabelText('노출 시작 일시')).toHaveProperty('value','2026-11-10T09:05:07');expect(screen.getByLabelText('노출 종료 일시')).toHaveProperty('value','2026-11-11T09:06:08');expect(screen.getByLabelText('버튼 이름 (선택)')).toHaveProperty('value','  내 버튼  ');expect(screen.getByLabelText('버튼 링크 (선택)')).toHaveProperty('value','/my-path?q=1#here');fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByText('팝업을 저장했습니다.');const before=JSON.parse(calls[0]!.init.body as string),after=JSON.parse(calls[2]!.init.body as string);expect(after).toMatchObject({id,version:5,title:'내 입력 행사',message:'내 설명\n  <literal>\t',buttonLabel:'내 버튼',buttonUrl:'/my-path?q=1#here',startsAt:'2026-11-10T00:05:07Z',endsAt:'2026-11-11T00:06:08Z'});expect(after.mutationId).not.toBe(before.mutationId);expect(after.mutationId).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
});
it('keeps the old baseline and input when the user declines rebase or closes the comparison',async()=>{
 const {calls}=await conflicted();compare();const panel=await screen.findByRole('region',{name:'최신 팝업과 내 입력 비교'});vi.spyOn(window,'confirm').mockReturnValue(false);fireEvent.click(within(panel).getByRole('button',{name:'내 입력을 유지하여 다시 편집'}));expect(screen.getByText('기록 버전 3')).toBeTruthy();expect(screen.getByRole('button',{name:'초안 저장'})).toHaveProperty('disabled',true);fireEvent.click(within(panel).getByRole('button',{name:'비교 닫기'}));expect(screen.queryByRole('region',{name:'최신 팝업과 내 입력 비교'})).toBeNull();expect(screen.getByLabelText('팝업 제목')).toHaveProperty('value','내 입력 행사');expect(screen.getByRole('button',{name:'최신 팝업과 비교'})).toBe(document.activeElement);expect(calls).toHaveLength(2);
});
it.each([[],[{...latest,id:'22345678-1234-4234-8234-123456789012'}],[{...latest,version:3}],[{...latest,version:2}],[{...latest,version:Number.MAX_SAFE_INTEGER}]].map(items=>({items:items as PopupRecord[]})))('fails closed for missing/foreign/not-newer latest membership while preserving input (%j)',async({items})=>{
 const {calls}=await conflicted(async()=>Response.json({...latestPage,items}));compare();await screen.findByText(/최신 팝업을 비교하지 못했습니다/);expect(screen.queryByRole('region',{name:'최신 팝업과 내 입력 비교'})).toBeNull();expect(screen.getByLabelText('팝업 제목')).toHaveProperty('value','내 입력 행사');expect(screen.getByText('기록 버전 3')).toBeTruthy();expect(screen.getByRole('button',{name:'초안 저장'})).toHaveProperty('disabled',true);expect(calls).toHaveLength(2);
});
it.each([401,403])('wipes cached private editor and comparison after latest GET %s',async(status)=>{
 await conflicted(async()=>Response.json({secret:'PRIVATE'},{status}));compare();await screen.findByText(status===401?'로그인이 필요합니다.':'팝업을 열람하거나 관리할 권한이 없습니다.');expect(screen.queryByLabelText('팝업 제목')).toBeNull();expect(document.body.textContent).not.toContain('내 입력 행사');expect(document.body.textContent).not.toContain('PRIVATE');
});
it('does not rebase when the fresh page revokes editing authority',async()=>{
 await conflicted(async()=>Response.json({...latestPage,operations:{view:true,create:false,edit:false,stop:false}}));compare();await screen.findByText('팝업을 열람하거나 관리할 권한이 없습니다.');expect(screen.queryByLabelText('팝업 제목')).toBeNull();
});
it('preserves the conflict draft on network failure and permits comparison retry using only GET',async()=>{
 let attempt=0;const {calls}=await conflicted(async()=>{if(++attempt===1)throw new Error('PRIVATE_SOCKET');return Response.json(latestPage);});compare();await screen.findByText(/최신 팝업을 비교하지 못했습니다/);expect(screen.getByLabelText('팝업 제목')).toHaveProperty('value','내 입력 행사');expect(document.body.textContent).not.toContain('PRIVATE_SOCKET');compare();await screen.findByRole('region',{name:'최신 팝업과 내 입력 비교'});expect(calls.filter(call=>call.init.method==='POST')).toHaveLength(1);
});
it.each(['source','actor'] as const)('aborts a late comparison after %s changes without exposing the old draft or latest copy',async(kind)=>{
 let finish!:(response:Response)=>void;const {view,calls}=await conflicted(()=>new Promise<Response>(resolve=>{finish=resolve;}));compare();const request=calls[1]!.init;view.rerender(<PopupWorkspace actorLabel={kind==='actor'?'새 운영자':'운영자'} initialPage={kind==='source'?{...page,items:[]}:page}/>);expect(request.signal!.aborted).toBe(true);await act(async()=>finish(Response.json(latestPage)));expect(screen.queryByRole('region',{name:'최신 팝업과 내 입력 비교'})).toBeNull();expect(screen.queryByLabelText('팝업 제목')).toBeNull();expect(document.body.textContent).not.toContain(latest.title);expect(document.body.textContent).not.toContain('내 입력 행사');
});
it('aborts a comparison on unmount and ignores its eventual response',async()=>{
 let finish!:(response:Response)=>void;const {view,calls}=await conflicted(()=>new Promise<Response>(resolve=>{finish=resolve;}));compare();view.unmount();expect(calls[1]!.init.signal!.aborted).toBe(true);await act(async()=>finish(Response.json(latestPage)));expect(screen.queryByRole('region')).toBeNull();
});
it('blocks duplicate requests and changes/exit/logout while comparison is pending',async()=>{
 let finish!:(response:Response)=>void;const {calls}=await conflicted(()=>new Promise<Response>(resolve=>{finish=resolve;}));compare();compare();fireEvent.change(screen.getByLabelText('팝업 제목'),{target:{value:'늦은 입력'}});fireEvent.click(screen.getByRole('button',{name:'목록으로'}));fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));expect(calls).toHaveLength(2);expect(screen.getByLabelText('팝업 제목')).toHaveProperty('value','내 입력 행사');await act(async()=>finish(Response.json(latestPage)));await screen.findByRole('region',{name:'최신 팝업과 내 입력 비교'});
});
it('guards comparison and adoption against composition and inert, then allows a single explicit adoption',async()=>{
 const {calls}=await conflicted();const title=screen.getByLabelText('팝업 제목');fireEvent.compositionStart(title);compare();expect(calls).toHaveLength(1);fireEvent.compositionEnd(title);const root=document.querySelector('.popup-workspace')!;root.setAttribute('inert','');compare();expect(calls).toHaveLength(1);root.removeAttribute('inert');compare();const panel=await screen.findByRole('region',{name:'최신 팝업과 내 입력 비교'});const adopt=within(panel).getByRole('button',{name:'내 입력을 유지하여 다시 편집'});const confirm=vi.spyOn(window,'confirm').mockReturnValue(true);
 fireEvent.compositionStart(title);fireEvent.click(adopt);expect(confirm).not.toHaveBeenCalled();fireEvent.compositionEnd(title);root.setAttribute('inert','');fireEvent.click(adopt);expect(confirm).not.toHaveBeenCalled();root.removeAttribute('inert');fireEvent.click(adopt);fireEvent.click(adopt);expect(confirm).toHaveBeenCalledTimes(1);expect(calls).toHaveLength(2);
});
it('rechecks owner authority after confirmation returns and refuses a changed scope',async()=>{
 const {view,calls}=await conflicted();compare();const panel=await screen.findByRole('region',{name:'최신 팝업과 내 입력 비교'});vi.spyOn(window,'confirm').mockImplementation(()=>{view.rerender(<PopupWorkspace actorLabel="다른 사용자" initialPage={{...page,items:[],operations:{view:true,create:false,edit:false,stop:false}}}/>);return true;});fireEvent.click(within(panel).getByRole('button',{name:'내 입력을 유지하여 다시 편집'}));expect(screen.queryByLabelText('팝업 제목')).toBeNull();expect(document.body.textContent).not.toContain(latest.title);expect(calls).toHaveLength(2);
});
it('uses the most recent local edits after comparison, with no silent automatic merging from the server',async()=>{
 const {calls}=await conflicted();compare();const panel=await screen.findByRole('region',{name:'최신 팝업과 내 입력 비교'});fireEvent.change(screen.getByLabelText('버튼 이름 (선택)'),{target:{value:'내 다른 버튼'}});expect(within(panel).getByText('내 다른 버튼')).toBeTruthy();vi.spyOn(window,'confirm').mockReturnValue(true);fireEvent.click(within(panel).getByRole('button',{name:'내 입력을 유지하여 다시 편집'}));expect(screen.getByLabelText('버튼 이름 (선택)')).toHaveProperty('value','내 다른 버튼');expect(screen.getByLabelText('버튼 링크 (선택)')).toHaveProperty('value','/join');expect(calls).toHaveLength(2);
});
it('bounds a stalled comparison and permits only another GET while preserving the original draft',async()=>{
 const {calls,fetcher}=await conflicted(()=>new Promise<Response>(()=>{}));vi.useFakeTimers();compare();await act(async()=>{await vi.advanceTimersByTimeAsync(45000);});expect(calls[1]!.init.signal!.aborted).toBe(true);expect(screen.getByText(/최신 팝업을 비교하지 못했습니다/)).toBeTruthy();expect(screen.getByLabelText('팝업 제목')).toHaveProperty('value','내 입력 행사');expect(screen.getByRole('button',{name:'초안 저장'})).toHaveProperty('disabled',true);fetcher.mockResolvedValueOnce(Response.json(latestPage));compare();await act(async()=>{await vi.advanceTimersByTimeAsync(0);});expect(screen.getByRole('region',{name:'최신 팝업과 내 입력 비교'})).toBeTruthy();expect(fetcher).toHaveBeenCalledTimes(3);
});
it('never offers rebase for an ambiguous 503 and preserves the exact original request on retry',async()=>{
 const calls:RequestInit[]=[];vi.stubGlobal('fetch',vi.fn(async(_path:string,init?:RequestInit)=>{calls.push(init!);return Response.json({},{status:503});}));render(<PopupWorkspace actorLabel="운영자" initialPage={page}/>);fireEvent.click(screen.getByRole('button',{name:'원래 행사 편집'}));fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');expect(screen.queryByRole('button',{name:'최신 팝업과 비교'})).toBeNull();fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));await screen.findByRole('alert');expect(calls[1]!.body).toBe(calls[0]!.body);
});
it.each([
 {endsAt:'2027-10-12T12:00:00Z'},
 {startsAt:null},
 {startsAt:null,endsAt:null,publication:'enabled'},
 {endsAt:'2026-02-30T00:00:00Z'},
 {buttonUrl:null},
 {buttonLabel:null},
 {buttonUrl:'javascript:alert(1)'},
 {message:'INVALID\u0000'},
])('rejects malformed latest period/button pair/copy without changing the conflict baseline (%j)',async(patch)=>{
 const {calls}=await conflicted(async()=>Response.json({...latestPage,items:[{...latest,...patch}]}));compare();await screen.findByText(/최신 팝업을 비교하지 못했습니다/);expect(screen.getByLabelText('팝업 제목')).toHaveProperty('value','내 입력 행사');expect(screen.getByLabelText('안내 문구')).toHaveProperty('value','내 설명\n  <literal>\t');expect(screen.getByText('기록 버전 3')).toBeTruthy();expect(screen.queryByRole('region',{name:'최신 팝업과 내 입력 비교'})).toBeNull();expect(calls.filter(call=>call.init.method==='POST')).toHaveLength(1);
});
it('adopts fresh edit permissions without manufacturing stop/create grants',async()=>{
 const {calls}=await conflicted(async()=>Response.json({...latestPage,operations:{view:true,create:false,edit:true,stop:false}}));compare();const panel=await screen.findByRole('region',{name:'최신 팝업과 내 입력 비교'});vi.spyOn(window,'confirm').mockReturnValue(true);fireEvent.click(within(panel).getByRole('button',{name:'내 입력을 유지하여 다시 편집'}));expect(screen.queryByRole('button',{name:'팝업 중단'})).toBeNull();expect(screen.getByRole('button',{name:'초안 저장'})).toHaveProperty('disabled',false);expect(calls).toHaveLength(2);
});
it('shows an enabled latest popup using the returned server asOf, never a made-up browser clock',async()=>{
 await conflicted(async()=>Response.json({...latestPage,items:[{...latest,publication:'enabled'}],asOf:'2026-10-09T07:30:00Z'}));compare();const panel=await screen.findByRole('region',{name:'최신 팝업과 내 입력 비교'});expect(within(panel).getByText('예약')).toBeTruthy();expect(panel.querySelector('time')?.getAttribute('datetime')).toBe(latest.updatedAt);expect(panel.querySelector('a')).toBeNull();
});
it('retains incomplete local button input on adoption and leaves existing save validation in control',async()=>{
 const {calls}=await conflicted();compare();const panel=await screen.findByRole('region',{name:'최신 팝업과 내 입력 비교'});fireEvent.change(screen.getByLabelText('버튼 이름 (선택)'),{target:{value:''}});vi.spyOn(window,'confirm').mockReturnValue(true);fireEvent.click(within(panel).getByRole('button',{name:'내 입력을 유지하여 다시 편집'}));expect(screen.getByLabelText('버튼 이름 (선택)')).toHaveProperty('value','');expect(screen.getByLabelText('버튼 링크 (선택)')).toHaveProperty('value','/join');fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');expect(calls).toHaveLength(2);
});
