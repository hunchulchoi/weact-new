import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,within} from '@testing-library/react';
import {ScheduleWorkspace} from '../src/components/ScheduleWorkspace';
import {schedulePage,scheduleRecord} from './schedule-fixtures';

afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
const page=schedulePage();
function open(){const view=render(<ScheduleWorkspace actorLabel="일정 담당자" initialPage={page}/>);fireEvent.click(screen.getByRole('button',{name:'안내 편집'}));return view;}
function input(label:string){return screen.getByLabelText(label) as HTMLInputElement|HTMLTextAreaElement;}
function change(label:string,value:string){fireEvent.change(input(label),{target:{value}});}
function save(){fireEvent.click(screen.getByRole('button',{name:'초안 저장'}));}
function feedback(label:string,message:string){const field=input(label);expect(field.getAttribute('aria-invalid')).toBe('true');const id=field.getAttribute('aria-describedby');expect(id).toBeTruthy();expect(document.getElementById(id!)?.textContent).toBe(message);expect(document.activeElement).toBe(field);}

describe('schedule field validation feedback',()=>{
 it.each([
  ['일정 제목','','일정 제목을 입력해 주세요.'],
  ['일정 제목','a'.repeat(121),'일정 제목은 120자 이내로 입력하고 줄바꿈·제어문자를 빼 주세요.'],
  ['일정 설명','','일정 설명을 입력해 주세요.'],
  ['일정 설명','문구\u0000','일정 설명은 4000자 이내로 입력하고 줄바꿈·탭 외 제어문자를 빼 주세요.'],
  ['장소 (선택)','😀'.repeat(161),'장소는 160자 이내로 입력하고 줄바꿈·제어문자를 빼 주세요.'],
  ['자세히 보기 링크 (선택)','javascript:alert(1)','사이트 경로(/로 시작) 또는 HTTPS 주소를 2000자 이내로 입력해 주세요. 한글 주소는 인코딩해 주세요.'],
 ] as const)('identifies/focuses invalid %s and preserves the entire draft without POST', (label,value,message)=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);open();change(label,value);change('일정 제목',label==='일정 제목'?value:'보존할 제목');save();feedback(label,message);expect(input(label).value).toBe(value);expect(input('일정 설명').value).toBe(label==='일정 설명'?value:scheduleRecord().description);expect(fetcher).not.toHaveBeenCalled();
 });
 it.each(['2026-10-10T21:00','2026-10-10T20:00'])('places end<=start feedback beside the end field (%s)',end=>{vi.stubGlobal('fetch',vi.fn());open();change('시작 일시','2026-10-10T21:00');change('종료 일시',end);save();feedback('종료 일시','종료 일시는 시작 일시보다 뒤여야 합니다.');expect(input('시작 일시').value).toBe('2026-10-10T21:00');expect(input('종료 일시').value).toBe(end);});
 it.each([['시작 일시','종료 일시'],['종료 일시','시작 일시']])('identifies the missing %s in a one-sided date pair',missing=>{vi.stubGlobal('fetch',vi.fn());open();change(missing,'');save();feedback(missing,missing+'를 입력해 주세요. 시작과 종료는 함께 입력해야 합니다.');});
 it('points to start when enabled needs dates, while an undated draft remains valid',async()=>{
  const fetcher=vi.fn(async(_url:string,init?:RequestInit)=>Response.json({...JSON.parse(init!.body as string),id:JSON.parse(init!.body as string).mutationId,version:1,updatedAt:page.asOf}));vi.stubGlobal('fetch',fetcher);render(<ScheduleWorkspace actorLabel="담당자" initialPage={page}/>);fireEvent.click(screen.getByRole('button',{name:'새 일정'}));change('일정 제목','미정');change('일정 설명','설명');fireEvent.click(screen.getByRole('button',{name:'사용 상태로 저장'}));feedback('시작 일시','사용 상태로 저장하려면 시작과 종료 일시를 입력해 주세요.');expect(fetcher).not.toHaveBeenCalled();save();await screen.findByText('일정을 저장했습니다.');expect(document.querySelector('[aria-invalid=true]')).toBeNull();expect(JSON.parse(fetcher.mock.calls[0]![1]!.body as string)).toMatchObject({startsAt:null,endsAt:null,publication:'draft'});
 });
 it('focuses only the first invalid field and removes its error as the user corrects the draft',()=>{
  vi.stubGlobal('fetch',vi.fn());open();change('일정 제목','');change('일정 설명','');save();feedback('일정 제목','일정 제목을 입력해 주세요.');expect(input('일정 설명').getAttribute('aria-invalid')).toBeNull();change('일정 제목','고친 제목');expect(input('일정 제목').getAttribute('aria-invalid')).toBeNull();save();feedback('일정 설명','일정 설명을 입력해 주세요.');
 });
 it('uses the same field feedback for preview and closes stop confirmation before focusing invalid input',()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);open();change('일정 제목','');fireEvent.click(screen.getByRole('button',{name:'미리보기'}));feedback('일정 제목','일정 제목을 입력해 주세요.');expect(screen.queryByRole('dialog')).toBeNull();fireEvent.click(screen.getByRole('button',{name:'일정 중단'}));fireEvent.click(within(screen.getByRole('dialog',{name:'일정 중단 확인'})).getByRole('button',{name:'중단하기'}));expect(screen.queryByRole('dialog')).toBeNull();feedback('일정 제목','일정 제목을 입력해 주세요.');expect(fetcher).not.toHaveBeenCalled();
 });
 it('clears old field explanations on owner/actor replacement without moving focus into the new scope',()=>{
  vi.stubGlobal('fetch',vi.fn());const view=open();change('일정 제목','');save();const oldId=input('일정 제목').getAttribute('aria-describedby');const next=schedulePage({items:[scheduleRecord({title:'다른 일정'})]});view.rerender(<ScheduleWorkspace actorLabel="다른 담당자" initialPage={next}/>);expect(document.querySelector('[aria-invalid=true]')).toBeNull();expect(document.getElementById(oldId!)).toBeNull();expect(screen.queryByRole('textbox')).toBeNull();fireEvent.click(screen.getByRole('button',{name:'다른 일정 편집'}));expect(input('일정 제목').getAttribute('aria-describedby')).toBeNull();expect(input('일정 제목').value).toBe('다른 일정');
 });
 it('does not validate/focus during IME or inert state',()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const view=open();change('일정 제목','');const title=input('일정 제목');fireEvent.compositionStart(title);save();expect(title.getAttribute('aria-invalid')).toBeNull();fireEvent.compositionEnd(title);view.container.setAttribute('inert','');fireEvent.submit(screen.getByRole('form',{name:'일정 편집'}));expect(title.getAttribute('aria-invalid')).toBeNull();expect(fetcher).not.toHaveBeenCalled();
 });
 it('does not submit a valid draft from an inert workspace',()=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const view=open();view.container.setAttribute('inert','');fireEvent.submit(screen.getByRole('form',{name:'일정 편집'}));expect(fetcher).not.toHaveBeenCalled();expect(screen.queryByRole('alert')).toBeNull();});
 it('rejects a captured old submit without applying old field feedback or focus to the new owner',()=>{
  vi.stubGlobal('fetch',vi.fn());const view=open();change('일정 제목','');const form=screen.getByRole('form',{name:'일정 편집'});const key=Object.keys(form).find(key=>key.startsWith('__reactProps$'))!;const submit=(form as unknown as Record<string,{onSubmit:(event:{preventDefault:()=>void})=>void}>)[key]!.onSubmit;
  const next=schedulePage({items:[scheduleRecord({title:'다음 일정'})]});view.rerender(<ScheduleWorkspace actorLabel="다음 담당자" initialPage={next}/>);fireEvent.click(screen.getByRole('button',{name:'다음 일정 편집'}));const current=input('일정 설명');current.focus();act(()=>submit({preventDefault(){}}));expect(document.querySelector('[aria-invalid=true]')).toBeNull();expect(screen.queryByRole('alert')).toBeNull();expect(document.activeElement).toBe(current);
 });
 it('preserves same frozen request after a503 and does not pretend a backend rejection identifies a local field',async()=>{
  const fetcher=vi.fn(async(_url:string,_init?:RequestInit)=>Response.json({},{status:503}));vi.stubGlobal('fetch',fetcher);open();change('일정 제목','보존');save();await screen.findByRole('alert');expect(document.querySelector('[aria-invalid=true]')).toBeNull();fireEvent.click(screen.getByRole('button',{name:'같은 요청 다시 시도'}));await act(async()=>{});expect(fetcher.mock.calls[1]![1]!.body).toBe(fetcher.mock.calls[0]![1]!.body);expect(input('일정 제목').value).toBe('보존');
 });
});
