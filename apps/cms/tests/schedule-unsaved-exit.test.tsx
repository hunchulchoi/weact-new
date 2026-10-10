import {afterEach,describe,expect,it,vi} from 'vitest';
import {StrictMode} from 'react';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {ScheduleWorkspace} from '../src/components/ScheduleWorkspace';
import {schedulePage,scheduleRecord} from './schedule-fixtures';

const record=scheduleRecord(),page=schedulePage();
const navigation=vi.hoisted(()=>({calls:0,guarded:false}));
vi.mock('../src/lib/logout-client',async original=>{
 const real=await original<typeof import('../src/lib/logout-client')>();
 return {...real,navigateAfterLogout:()=>{navigation.calls++;const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);navigation.guarded=event.defaultPrevented;}};
});
function setup(){return render(<ScheduleWorkspace actorLabel="합성 담당자" initialPage={page}/>);}
function edit(){fireEvent.click(screen.getByRole('button',{name:record.title+' 편집'}));}
function change(label:string,value:string){fireEvent.change(screen.getByLabelText(label),{target:{value}});}
function leave():boolean{const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);return event.defaultPrevented;}
afterEach(()=>{cleanup();vi.unstubAllGlobals();vi.restoreAllMocks();navigation.calls=0;navigation.guarded=false;});

describe('CP226 schedule draft browser-exit protection',()=>{
 it('leaves clean list and unchanged edit views unblocked without fetching',()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);setup();expect(leave()).toBe(false);edit();expect(leave()).toBe(false);expect(fetcher).not.toHaveBeenCalled();
 });
 it.each([['일정 제목','새 안내'],['일정 설명','수정 중인 문구\n원문'],['시작 일시','2026-10-12T21:00:15'],['종료 일시','2026-10-13T21:00:15'],['장소 (선택)','다른 버튼'],['자세히 보기 링크 (선택)','/other']])('protects unsaved %s without saving or mutating the record', (label,value)=>{
  const before=JSON.stringify(page),fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);setup();edit();change(label,value);expect(leave()).toBe(true);expect(fetcher).not.toHaveBeenCalled();expect(JSON.stringify(page)).toBe(before);expect(screen.getByLabelText(label)).toHaveProperty('value',value);
 });
 it('protects incomplete invalid input and removes the listener after exact reversal',()=>{
  setup();edit();change('일정 제목','');expect(leave()).toBe(true);change('일정 제목',record.title);expect(leave()).toBe(false);
 });
 it('protects a new schedule only after typing and clears after confirmed list return',()=>{
  const confirm=vi.spyOn(window,'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);setup();fireEvent.click(screen.getByRole('button',{name:'새 일정'}));expect(leave()).toBe(false);change('일정 설명','작성 중인 새 문구');expect(leave()).toBe(true);fireEvent.click(screen.getByRole('button',{name:'목록으로'}));expect(confirm).toHaveBeenCalledTimes(1);expect(screen.getByLabelText('일정 설명')).toHaveProperty('value','작성 중인 새 문구');expect(leave()).toBe(true);fireEvent.click(screen.getByRole('button',{name:'목록으로'}));expect(confirm).toHaveBeenCalledTimes(2);expect(screen.queryByRole('form',{name:'일정 편집'})).toBeNull();expect(leave()).toBe(false);
 });
 it('keeps the guard while saving and clears only after validated canonical success',async()=>{
  let resolve!:(response:Response)=>void;const fetcher=vi.fn((_url:string,_init:RequestInit)=>new Promise<Response>(done=>{resolve=done;}));vi.stubGlobal('fetch',fetcher);setup();edit();change('일정 제목','저장할 안내');fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));expect(leave()).toBe(true);expect(fetcher).toHaveBeenCalledTimes(1);const input=JSON.parse(fetcher.mock.calls[0][1].body as string);await act(async()=>resolve(Response.json({...input,version:record.version+1,updatedAt:page.asOf})));expect(await screen.findByText('일정을 저장했습니다.')).toBeTruthy();expect(leave()).toBe(false);change('일정 설명','저장 이후 새 문구');expect(leave()).toBe(true);
 });
 it('retains the guard and original input after ambiguous save failure',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({message:'PRIVATE'},{status:503})));setup();edit();change('일정 설명','계속 보관할 입력');fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');expect(leave()).toBe(true);expect(screen.getByLabelText('일정 설명')).toHaveProperty('value','계속 보관할 입력');expect(document.body.textContent).not.toContain('PRIVATE');
 });
 it.each([401,403])('clears the guard when native authority %s clears the private draft',async(status)=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({},{status})));setup();edit();change('일정 설명','권한 확인 전 입력');expect(leave()).toBe(true);fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');expect(screen.queryByRole('form',{name:'일정 편집'})).toBeNull();expect(leave()).toBe(false);
 });
 it('drops the old source guard and ignores its late save result after owner page refresh',async()=>{
  let resolve!:(response:Response)=>void;const fetcher=vi.fn((_url:string,_init:RequestInit)=>new Promise<Response>(done=>{resolve=done;}));vi.stubGlobal('fetch',fetcher);const view=setup();edit();change('일정 제목','이전 owner 입력');fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));const init=fetcher.mock.calls[0][1],input=JSON.parse(init.body as string);view.rerender(<ScheduleWorkspace actorLabel="새 담당자" initialPage={{...page,items:[],operations:{view:true,create:false,edit:false,stop:false}}}/>);expect(init.signal!.aborted).toBe(true);expect(leave()).toBe(false);await act(async()=>resolve(Response.json({...input,version:record.version+1,updatedAt:page.asOf})));expect(leave()).toBe(false);expect(screen.queryByText('일정을 저장했습니다.')).toBeNull();expect(screen.queryByRole('form',{name:'일정 편집'})).toBeNull();
 });
 it('does not retain a browser-exit listener after unmount',()=>{
  const view=setup();edit();change('일정 제목','나가기 전 입력');expect(leave()).toBe(true);view.unmount();expect(leave()).toBe(false);
 });
 it('asks about dirty inputs before issuing any logout command and retains inputs when declined',()=>{
  vi.spyOn(window,'confirm').mockReturnValue(false);const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);setup();edit();change('일정 제목','로그아웃 전 입력');fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));expect(window.confirm).toHaveBeenCalledTimes(1);expect(fetcher).not.toHaveBeenCalled();expect(leave()).toBe(true);expect(screen.getByLabelText('일정 제목')).toHaveProperty('value','로그아웃 전 입력');
 });
 it('does not re-prompt successful logout navigation or allow editing while logout is pending',async()=>{
  let resolve!:(response:Response)=>void;const fetcher=vi.fn((_url:string,_init:RequestInit)=>new Promise<Response>(done=>{resolve=done;}));vi.stubGlobal('fetch',fetcher);vi.spyOn(window,'confirm').mockReturnValue(true);setup();edit();change('일정 제목','확인한 이탈 입력');fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));expect(window.confirm).toHaveBeenCalledTimes(1);expect(fetcher.mock.calls[0][0]).toBe('/api/cms/logout');expect(leave()).toBe(false);expect(screen.getByLabelText('일정 제목').closest('fieldset')).toHaveProperty('disabled',true);fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));expect(fetcher).toHaveBeenCalledTimes(1);await act(async()=>resolve(Response.json({loggedOut:true})));expect(navigation.calls).toBe(1);expect(navigation.guarded).toBe(false);
 });
 it('restores the guard and untouched input if confirmed logout fails',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({},{status:503})));vi.spyOn(window,'confirm').mockReturnValue(true);setup();edit();change('일정 설명','로그아웃 실패 후 입력');fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));await screen.findByText('로그아웃하지 못했습니다. 다시 시도해 주세요.');expect(leave()).toBe(true);expect(screen.getByLabelText('일정 설명')).toHaveProperty('value','로그아웃 실패 후 입력');expect(screen.getByLabelText('일정 설명').closest('fieldset')).toHaveProperty('disabled',false);expect(navigation.calls).toBe(0);
 });
 it('blocks logout during an active schedule save before any other command can race it',async()=>{
  let resolve!:(response:Response)=>void;const fetcher=vi.fn((_url:string,_init:RequestInit)=>new Promise<Response>(done=>{resolve=done;}));vi.stubGlobal('fetch',fetcher);setup();edit();change('일정 제목','진행 중 입력');fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));expect(screen.getByRole('button',{name:'로그아웃'})).toHaveProperty('disabled',true);fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));expect(fetcher).toHaveBeenCalledTimes(1);const input=JSON.parse(fetcher.mock.calls[0][1].body as string);await act(async()=>resolve(Response.json({...input,version:record.version+1,updatedAt:page.asOf})));expect(await screen.findByText('일정을 저장했습니다.')).toBeTruthy();expect(screen.getByRole('button',{name:'로그아웃'})).toHaveProperty('disabled',false);
 });
});

 describe('schedule-specific exit authority and composition boundaries',()=>{
 it('protects an IME draft while blocking logout until composition ends',async()=>{
  vi.spyOn(window,'confirm').mockReturnValue(false);const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);setup();edit();const input=screen.getByLabelText('일정 제목');fireEvent.compositionStart(input);change('일정 제목','조합 중');expect(leave()).toBe(true);expect(screen.getByRole('button',{name:'로그아웃'})).toHaveProperty('disabled',true);fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));expect(fetcher).not.toHaveBeenCalled();expect(window.confirm).not.toHaveBeenCalled();fireEvent.compositionEnd(input);fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));expect(window.confirm).toHaveBeenCalledTimes(1);expect(leave()).toBe(true);expect(fetcher).not.toHaveBeenCalled();
 });
 it('blocks logout during the current list refresh and reenables it only after the response',async()=>{
  let resolve!:(response:Response)=>void;const fetcher=vi.fn((_url:string,_init:RequestInit)=>new Promise<Response>(done=>{resolve=done;}));vi.stubGlobal('fetch',fetcher);setup();fireEvent.click(screen.getByRole('button',{name:'일정 새로고침'}));expect(screen.getByRole('button',{name:'로그아웃'})).toHaveProperty('disabled',true);fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));expect(fetcher).toHaveBeenCalledTimes(1);await act(async()=>resolve(Response.json(page)));expect(screen.getByRole('button',{name:'로그아웃'})).toHaveProperty('disabled',false);expect(leave()).toBe(false);
 });
 it('clears dirty input and protection on a fresh page with revoked edit permissions',()=>{
  const view=setup();edit();change('일정 설명','권한 철회 전 입력');expect(leave()).toBe(true);view.rerender(<ScheduleWorkspace actorLabel="현재 담당자" initialPage={{...page,operations:{view:true,create:false,edit:false,stop:false}}}/>);expect(leave()).toBe(false);expect(screen.queryByRole('form',{name:'일정 편집'})).toBeNull();expect(screen.queryByRole('button',{name:record.title+' 편집'})).toBeNull();
 });
 it('keeps conflict input protected without retrying a stale version',async()=>{
  const fetcher=vi.fn(async()=>Response.json({},{status:409}));vi.stubGlobal('fetch',fetcher);setup();edit();change('일정 설명','충돌 입력');fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));await screen.findByRole('alert');expect(leave()).toBe(true);expect(screen.getByLabelText('일정 설명')).toHaveProperty('value','충돌 입력');fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));expect(fetcher).toHaveBeenCalledTimes(1);
 });
 it('retains the current raw draft during logout even when synthetic change handlers are delivered',async()=>{
  let resolve!:(response:Response)=>void;vi.stubGlobal('fetch',vi.fn((_url:string,_init:RequestInit)=>new Promise<Response>(done=>{resolve=done;})));vi.spyOn(window,'confirm').mockReturnValue(true);setup();edit();change('일정 제목','로그아웃 대기 입력');fireEvent.click(screen.getByRole('button',{name:'로그아웃'}));change('일정 제목','늦은 변경');expect(screen.getByLabelText('일정 제목')).toHaveProperty('value','로그아웃 대기 입력');await act(async()=>resolve(Response.json({},{status:503})));await screen.findByText('로그아웃하지 못했습니다. 다시 시도해 주세요.');expect(leave()).toBe(true);expect(screen.getByLabelText('일정 제목')).toHaveProperty('value','로그아웃 대기 입력');
 });
 it('cleans listeners after StrictMode remount and unmount without saving',()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const view=render(<StrictMode><ScheduleWorkspace actorLabel="담당자" initialPage={page}/></StrictMode>);edit();change('일정 제목','StrictMode 입력');expect(leave()).toBe(true);view.unmount();expect(leave()).toBe(false);expect(fetcher).not.toHaveBeenCalled();
 });
 });
