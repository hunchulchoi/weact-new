import {act,fireEvent,render,screen,within} from '@testing-library/react';
import {describe,it,expect,vi,afterEach} from 'vitest';
import {ScheduleWorkspace} from '@/components/ScheduleWorkspace';
import type {SchedulePage,ScheduleRecord} from '@/contracts/schedules';
const record:ScheduleRecord={id:'12345678-1234-4234-8234-123456789012',version:1,title:'월별 현장 행사',description:'현장 이야기',startsAt:'2026-10-09T15:00:00Z',endsAt:'2026-10-10T15:00:00Z',publication:'enabled',location:null,detailsUrl:null,updatedAt:'2026-10-09T00:00:00Z'};
const page:SchedulePage={items:[record],operations:{view:true,create:false,edit:false,stop:false},asOf:'2026-10-09T16:00:00Z'};
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
describe('schedule workspace calendar integration',()=>{
 it('changes the existing list into an actual monthly calendar and back without extra network',()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);render(<ScheduleWorkspace actorLabel="운영자" initialPage={page}/>);expect(document.querySelector('.schedule-workspace__list')).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'달력 보기'}));expect(screen.getByRole('region',{name:'월별 일정'})).toBeTruthy();expect(document.querySelector('.schedule-workspace__list')).toBeNull();expect(screen.getByRole('button',{name:'달력 보기'}).getAttribute('aria-pressed')).toBe('true');
  fireEvent.click(screen.getByRole('button',{name:'목록 보기'}));expect(screen.queryByRole('region',{name:'월별 일정'})).toBeNull();expect(document.querySelector('.schedule-workspace__list')).toBeTruthy();expect(fetcher).not.toHaveBeenCalled();
 });
 it('opens the real existing preview from an event and returns focus to the calendar trigger',()=>{
  render(<ScheduleWorkspace actorLabel="운영자" initialPage={page}/>);fireEvent.click(screen.getByRole('button',{name:'달력 보기'}));const trigger=screen.getByRole('button',{name:record.title+' 미리보기'});trigger.focus();fireEvent.click(trigger);
  const dialog=screen.getByRole('dialog',{name:'일정 미리보기'});expect(within(dialog).getByText(record.description)).toBeTruthy();fireEvent.click(within(dialog).getByRole('button',{name:'미리보기 닫기'}));expect(document.activeElement).toBe(trigger);expect(screen.queryByRole('button',{name:record.title+' 편집'})).toBeNull();
 });
 it('opens the same authorized editor with current owner/version and preserves list-mode choice when returning',()=>{
  render(<ScheduleWorkspace actorLabel="운영자" initialPage={{...page,operations:{...page.operations,edit:true,stop:true}}}/>);fireEvent.click(screen.getByRole('button',{name:'달력 보기'}));fireEvent.click(screen.getByRole('button',{name:record.title+' 편집'}));expect(screen.getByRole('textbox',{name:'일정 제목'})).toHaveProperty('value',record.title);expect(screen.getByText('기록 버전 1')).toBeTruthy();fireEvent.click(screen.getByRole('button',{name:'목록으로'}));expect(screen.getByRole('region',{name:'월별 일정'})).toBeTruthy();
 });
 it.each([401,403] as const)('wipes the displayed calendar on refresh and leaves it cleared after authority %s',async status=>{
  let resolve!:(response:Response)=>void;vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(done=>{resolve=done;})));render(<ScheduleWorkspace actorLabel="운영자" initialPage={page}/>);fireEvent.click(screen.getByRole('button',{name:'달력 보기'}));fireEvent.click(screen.getByRole('button',{name:'일정 새로고침'}));expect(screen.queryByRole('region',{name:'월별 일정'})).toBeNull();expect(screen.queryByText(record.title)).toBeNull();await act(async()=>resolve(Response.json({},{status})));expect(screen.getByRole('alert')).toBeTruthy();expect(screen.queryByRole('button',{name:'달력 보기'})).toBeNull();expect(screen.queryByText(record.title)).toBeNull();
 });
 it('drops a selected event and calendar state after owner-page replacement',()=>{
  const {rerender}=render(<ScheduleWorkspace actorLabel="운영자" initialPage={page}/>);fireEvent.click(screen.getByRole('button',{name:'달력 보기'}));rerender(<ScheduleWorkspace actorLabel="다른 운영자" initialPage={{...page,items:[]}}/>);expect(screen.queryByRole('region',{name:'월별 일정'})).toBeNull();expect(screen.queryByText(record.title)).toBeNull();expect(screen.getByText('등록된 일정이 없습니다.')).toBeTruthy();
 });
});
