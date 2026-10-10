import type {ReactNode} from 'react';
import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {AnimalWorkspace} from '../src/components/AnimalWorkspace';
import {EMPTY_ANIMAL_FILTERS,type DomainAnimalFilters,type DomainAnimalPage,type DomainAnimalSummary} from '../src/contracts/domain-animals';
vi.mock('@/components/AnimalGridPhotos',()=>({AnimalGridPhotos:({children}:{children:ReactNode})=><>{children}</>,AnimalGridPhotoCell:()=> <span>사진 없음</span>}));
const row:DomainAnimalSummary={id:'12345678-1234-4234-8234-123456789012',version:1,name:'하늘',species:'dog',protection:'in_care',adoption:'available',application:'open',publication:'draft',isPublic:false,publicTab:null,updatedAt:'2026-10-10T00:00:00Z',canEdit:false};
const filters:DomainAnimalFilters={...EMPTY_ANIMAL_FILTERS,q:'하늘',offset:24,adoption:'available',publication:'draft'};
const page:DomainAnimalPage={items:[row],offset:24,limit:24,total:25,hasMore:false};
const fresh:DomainAnimalPage={items:[row],offset:0,limit:24,total:1,hasMore:false};
beforeEach(()=>window.history.replaceState(null,'','/admin/animals'));
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
function setup(){return render(<AnimalWorkspace actorLabel="개체 담당자" initialPage={page} initialFilters={filters}/>);}
function region(){return screen.getByRole('region',{name:'적용된 검색 조건'});}
function url(value:string){return new URL(value,'https://weact-new.devfor.link');}
describe('animal workspace applied-filter operations',()=>{
 it('shows only applied q while preserving a different unsubmitted input',()=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);setup();fireEvent.change(screen.getByRole('searchbox',{name:'이름 검색'}),{target:{value:'미제출 이름'}});expect(region().textContent).toContain('이름 검색: “하늘”');expect(region().textContent).not.toContain('미제출');expect(fetcher).not.toHaveBeenCalled();expect(new URLSearchParams(window.location.search).get('q')).toBe('하늘');});
 it('clears one state using fresh GET, offset zero, preserved applied q and preserved draft q',async()=>{
  const fetcher=vi.fn(async(_path:string,_init?:RequestInit)=>Response.json(fresh));vi.stubGlobal('fetch',fetcher);setup();
  fireEvent.change(screen.getByRole('searchbox',{name:'이름 검색'}),{target:{value:'미제출 이름'}});fireEvent.click(within(region()).getByRole('button',{name:'입양 상태 조건 해제'}));
  await waitFor(()=>expect(fetcher).toHaveBeenCalledOnce());const [path,init]=fetcher.mock.calls[0]!;
  expect(Object.fromEntries(url(path).searchParams)).toEqual({...filters,offset:'0',adoption:''});expect(init).toMatchObject({credentials:'same-origin',cache:'no-store',redirect:'error'});expect(init?.method??'GET').toBe('GET');
  expect(screen.getByRole('searchbox',{name:'이름 검색'})).toHaveProperty('value','미제출 이름');expect(new URLSearchParams(window.location.search).get('q')).toBe('하늘');expect(new URLSearchParams(window.location.search).get('adoption')).toBeNull();
  await screen.findByRole('button',{name:'하늘 상세 보기'});expect(within(region()).queryByRole('button',{name:'입양 상태 조건 해제'})).toBeNull();
 });
 it.each(['이름 검색 조건 해제','조건 모두 해제'])('explicit %s clears both applied and draft name',async label=>{const fetcher=vi.fn(async(_path:string)=>Response.json(fresh));vi.stubGlobal('fetch',fetcher);setup();fireEvent.change(screen.getByRole('searchbox',{name:'이름 검색'}),{target:{value:'미제출 이름'}});fireEvent.click(within(region()).getByRole('button',{name:label}));await waitFor(()=>expect(fetcher).toHaveBeenCalledOnce());expect(screen.getByRole('searchbox',{name:'이름 검색'})).toHaveProperty('value','');expect(url(fetcher.mock.calls[0]![0]).searchParams.get('q')).toBe('');expect(window.location.pathname).toBe('/admin/animals');expect(new URLSearchParams(window.location.search).get('q')).toBeNull();if(label==='조건 모두 해제'){expect(screen.queryByRole('region',{name:'적용된 검색 조건'})).toBeNull();expect(window.location.search).toBe('');}else expect(url(fetcher.mock.calls[0]![0]).searchParams.get('adoption')).toBe('available');});
 it('aborts an old filtered response and cannot revive old rows after reset',async()=>{
  const pending:Array<{resolve:(value:Response)=>void;signal:AbortSignal}>=[];vi.stubGlobal('fetch',vi.fn((_path:string,init?:RequestInit)=>new Promise<Response>(resolve=>pending.push({resolve,signal:init!.signal!}))));setup();
  fireEvent.click(within(region()).getByRole('button',{name:'입양 상태 조건 해제'}));fireEvent.click(within(region()).getByRole('button',{name:'조건 모두 해제'}));expect(pending).toHaveLength(2);expect(pending[0]!.signal.aborted).toBe(true);
  await act(async()=>pending[1]!.resolve(Response.json({...fresh,items:[{...row,name:'현재 이름'}]})));expect(screen.getByRole('button',{name:'현재 이름 상세 보기'})).toBeTruthy();await act(async()=>pending[0]!.resolve(Response.json({...fresh,items:[{...row,name:'이전 범위 이름'}]})));expect(screen.queryByText('이전 범위 이름')).toBeNull();
 });
 it('returns keyboard focus to the search input after removing the focused condition',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json(fresh)));setup();const button=within(region()).getByRole('button',{name:'입양 상태 조건 해제'});button.focus();fireEvent.click(button);expect(screen.getByRole('searchbox',{name:'이름 검색'})).toBe(document.activeElement);await screen.findByRole('button',{name:'하늘 상세 보기'});});
 it.each([401,403])('clears old names when current authority returns %i during reset',async status=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:{message:'private-cookie'}},{status})));setup();fireEvent.click(within(region()).getByRole('button',{name:'조건 모두 해제'}));await screen.findByRole('alert');expect(screen.queryByText('하늘')).toBeNull();expect(screen.getByRole('alert').textContent).toBe(status===401?'로그인이 필요합니다.':'개체 자료를 열람할 권한이 없습니다.');expect(document.body.textContent).not.toContain('private-cookie');});
 it('restores applied filters and page from its own history with a fresh read after clearing',async()=>{
  const fetcher=vi.fn(async(path:string)=>Response.json({...fresh,offset:Number(url(path).searchParams.get('offset')),total:25,hasMore:Number(url(path).searchParams.get('offset'))===0}));vi.stubGlobal('fetch',fetcher);setup();
  const original={state:window.history.state,uri:window.location.pathname+window.location.search};fireEvent.click(within(region()).getByRole('button',{name:'조건 모두 해제'}));await screen.findByRole('button',{name:'하늘 상세 보기'});
  window.history.replaceState(original.state,'',original.uri);fireEvent(window,new PopStateEvent('popstate',{state:original.state}));await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(2));
  expect(Object.fromEntries(url(fetcher.mock.calls[1]![0]).searchParams)).toEqual({...filters,offset:'24'});expect(screen.getByRole('searchbox',{name:'이름 검색'})).toHaveProperty('value','하늘');expect(within(region()).getByRole('button',{name:'입양 상태 조건 해제'})).toBeTruthy();
 });
 it('blocks filter removal during Korean composition and allows it after composition ends',async()=>{
  const fetcher=vi.fn(async()=>Response.json(fresh));vi.stubGlobal('fetch',fetcher);setup();const input=screen.getByRole('searchbox',{name:'이름 검색'});fireEvent.compositionStart(input);
  const button=within(region()).getByRole('button',{name:'조건 모두 해제'});expect(button).toHaveProperty('disabled',true);fireEvent.click(button);expect(fetcher).not.toHaveBeenCalled();fireEvent.compositionEnd(input);fireEvent.click(within(region()).getByRole('button',{name:'조건 모두 해제'}));await waitFor(()=>expect(fetcher).toHaveBeenCalledOnce());
 });
 it('does not expose old actor rows or applied query after a new scoped receipt',async()=>{
  const fetcher=vi.fn(async(_path:string)=>Response.json(fresh));vi.stubGlobal('fetch',fetcher);const view=setup();const otherFilters={...EMPTY_ANIMAL_FILTERS,q:'현재 계정 이름'};
  view.rerender(<AnimalWorkspace actorLabel="다른 담당자" initialPage={{...fresh,items:[]}} initialFilters={otherFilters}/>);
  expect(screen.queryByRole('button',{name:'하늘 상세 보기'})).toBeNull();expect(region().textContent).not.toContain('“하늘”');expect(region().textContent).toContain('현재 계정 이름');
  fireEvent.click(within(region()).getByRole('button',{name:'이름 검색 조건 해제'}));await waitFor(()=>expect(fetcher).toHaveBeenCalledOnce());expect(Object.fromEntries(url(fetcher.mock.calls[0]![0]).searchParams)).toEqual({...EMPTY_ANIMAL_FILTERS,offset:'0'});
 });
});
