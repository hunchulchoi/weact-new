import type {ReactNode} from 'react';
import {act,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {AnimalWorkspace} from '../src/components/AnimalWorkspace';
import {EMPTY_ANIMAL_FILTERS,type DomainAnimalFilters,type DomainAnimalPage,type DomainAnimalSummary} from '../src/contracts/domain-animals';

// This suite exercises real list requests/navigation; photo requests have their own product suites.
vi.mock('@/components/AnimalGridPhotos',()=>({AnimalGridPhotos:({children}:{children:ReactNode})=><>{children}</>,AnimalGridPhotoCell:()=> <span>사진 없음</span>}));

const row:DomainAnimalSummary={id:'12345678-1234-4234-8234-123456789012',version:1,name:'하늘',species:'dog',protection:'in_care',adoption:'available',application:'open',publication:'draft',isPublic:false,publicTab:null,updatedAt:'2026-10-10T00:00:00Z',canEdit:false};
const filters:DomainAnimalFilters={...EMPTY_ANIMAL_FILTERS,q:'이미 검색한 이름'};
const page:DomainAnimalPage={items:[row],offset:0,limit:24,total:49,hasMore:true};
const draft='  아직 제출하지 않은 이름 😀  ';
const input=()=>screen.getByRole('searchbox',{name:'이름 검색'});
const parsed=(path:string)=>new URL(path,'https://weact-new.devfor.link');
function setup(offset=0){return render(<AnimalWorkspace actorLabel="개체 담당자" initialPage={{...page,offset,hasMore:offset+24<page.total}} initialFilters={{...filters,offset}}/>);}
function stubRead(){const fetcher=vi.fn(async(path:string,_init?:RequestInit)=>{const offset=Number(parsed(path).searchParams.get('offset'));return Response.json({...page,offset,hasMore:offset+24<page.total});});vi.stubGlobal('fetch',fetcher);return fetcher;}
beforeEach(()=>window.history.replaceState({__NA:true,tree:'Next-tree'},'','/admin/animals'));
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

describe('animal list keeps an unsubmitted name while changing list controls',()=>{
 it.each([
  ['보호 상태','protection','deceased'],['입양 상태','adoption','adopted'],
  ['입양 신청 상태','application','under_review'],['공개 상태','publication','hidden'],
  ['공개 목록','publicTab','adopted'],
 ] as const)('preserves the input when %s changes, without submitting its draft',async(label,key,value)=>{
  const fetcher=stubRead();setup(24);fireEvent.change(input(),{target:{value:draft}});
  fireEvent.change(screen.getByRole('combobox',{name:label}),{target:{value}});
  expect(input()).toHaveProperty('value',draft);
  await screen.findByRole('button',{name:'하늘 상세 보기'});
  expect(fetcher).toHaveBeenCalledOnce();const request=parsed(fetcher.mock.calls[0]![0]);
  expect(request.searchParams.get('q')).toBe(filters.q);expect(request.searchParams.get(key)).toBe(value);expect(request.searchParams.get('offset')).toBe('0');
  expect(new URLSearchParams(window.location.search).get('q')).toBe(filters.q);
  expect(within(screen.getByRole('region',{name:'적용된 검색 조건'})).getByText('이름 검색: “'+filters.q+'”')).toBeTruthy();
  expect(JSON.stringify(window.history.state)).not.toContain(draft);
 });

 it.each([['다음 페이지',0,24],['이전 페이지',24,0]] as const)('keeps the draft through %s and a fresh result',async(label,start,offset)=>{
  const fetcher=stubRead();setup(start);fireEvent.change(input(),{target:{value:draft}});fireEvent.click(screen.getByRole('button',{name:label}));
  expect(input()).toHaveProperty('value',draft);await screen.findByRole('button',{name:'하늘 상세 보기'});
  expect(input()).toHaveProperty('value',draft);expect(fetcher).toHaveBeenCalledOnce();
  expect(parsed(fetcher.mock.calls[0]![0]).searchParams.get('offset')).toBe(String(offset));
  expect(parsed(fetcher.mock.calls[0]![0]).searchParams.get('q')).toBe(filters.q);
 });

 it('submits the retained exact input only when the operator presses search',async()=>{
  const fetcher=stubRead();setup();fireEvent.change(input(),{target:{value:draft}});
  fireEvent.change(screen.getByRole('combobox',{name:'입양 상태'}),{target:{value:'adopted'}});
  await screen.findByRole('button',{name:'하늘 상세 보기'});fireEvent.submit(screen.getByRole('form',{name:'개체 이름 검색'}));
  await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(2));
  expect(parsed(fetcher.mock.calls[0]![0]).searchParams.get('q')).toBe(filters.q);
  expect(parsed(fetcher.mock.calls[1]![0]).searchParams.get('q')).toBe(draft);
  expect(parsed(fetcher.mock.calls[1]![0]).searchParams.get('adoption')).toBe('adopted');
  expect(parsed(fetcher.mock.calls[1]![0]).searchParams.get('offset')).toBe('0');
  expect(new URLSearchParams(window.location.search).get('q')).toBe(draft);expect(input()).toHaveProperty('value',draft);
 });

 it('does not replace further typing when the pending filtered result arrives',async()=>{
  let finish!:(response:Response)=>void;vi.stubGlobal('fetch',vi.fn((_path:string)=>new Promise<Response>(resolve=>{finish=resolve;})));
  setup();fireEvent.change(input(),{target:{value:draft}});fireEvent.change(screen.getByRole('combobox',{name:'공개 상태'}),{target:{value:'hidden'}});
  expect(input()).toHaveProperty('value',draft);fireEvent.change(input(),{target:{value:draft+'더 입력'}});
  await act(async()=>finish(Response.json(page)));expect(input()).toHaveProperty('value',draft+'더 입력');
  expect(new URLSearchParams(window.location.search).get('q')).toBe(filters.q);
 });

 it('retains the draft on failure and manual retry while retrying only the applied query',async()=>{
  let calls=0;const fetcher=vi.fn(async(_path:string)=>Response.json(page,{status:++calls===1?503:200}));vi.stubGlobal('fetch',fetcher);
  setup();fireEvent.change(input(),{target:{value:draft}});fireEvent.change(screen.getByRole('combobox',{name:'공개 상태'}),{target:{value:'hidden'}});
  await screen.findByRole('alert');expect(input()).toHaveProperty('value',draft);fireEvent.click(screen.getByRole('button',{name:'다시 불러오기'}));
  await screen.findByRole('button',{name:'하늘 상세 보기'});expect(input()).toHaveProperty('value',draft);expect(fetcher).toHaveBeenCalledTimes(2);
  for(const [path] of fetcher.mock.calls)expect(parsed(path).searchParams.get('q')).toBe(filters.q);
 });

 it('still discards the draft when the operator explicitly clears the applied name',async()=>{
  const fetcher=stubRead();setup();fireEvent.change(input(),{target:{value:draft}});
  fireEvent.click(screen.getByRole('button',{name:'이름 검색 조건 해제'}));await screen.findByRole('button',{name:'하늘 상세 보기'});
  expect(input()).toHaveProperty('value','');expect(parsed(fetcher.mock.calls[0]![0]).searchParams.get('q')).toBe('');
 });

 it('keeps composition/navigation blocking and resumes without losing the composed draft',async()=>{
  const fetcher=stubRead();setup();fireEvent.compositionStart(input());fireEvent.change(input(),{target:{value:draft}});
  fireEvent.change(screen.getByRole('combobox',{name:'입양 상태'}),{target:{value:'adopted'}});fireEvent.click(screen.getByRole('button',{name:'다음 페이지'}));
  expect(fetcher).not.toHaveBeenCalled();expect(input()).toHaveProperty('value',draft);
  fireEvent.compositionEnd(input());fireEvent.change(screen.getByRole('combobox',{name:'입양 상태'}),{target:{value:'adopted'}});
  await screen.findByRole('button',{name:'하늘 상세 보기'});expect(input()).toHaveProperty('value',draft);expect(fetcher).toHaveBeenCalledOnce();
 });

 it('wipes the draft on an authoritative actor/scope change and discards an old filtered response',async()=>{
  let finish!:(response:Response)=>void;let signal!:AbortSignal;vi.stubGlobal('fetch',vi.fn((_path:string,init?:RequestInit)=>new Promise<Response>(resolve=>{finish=resolve;signal=init!.signal!;})));
  const view=setup();fireEvent.change(input(),{target:{value:draft}});fireEvent.change(screen.getByRole('combobox',{name:'공개 상태'}),{target:{value:'hidden'}});
  const currentFilters={...EMPTY_ANIMAL_FILTERS,q:'현재 계정 검색'};
  view.rerender(<AnimalWorkspace actorLabel="새 담당자" initialPage={{...page,items:[{...row,name:'현재 계정 개체'}]}} initialFilters={currentFilters}/>);
  expect(signal.aborted).toBe(true);expect(input()).toHaveProperty('value',currentFilters.q);
  await act(async()=>finish(Response.json({...page,items:[{...row,name:'이전 계정 개체'}]})));
  expect(screen.queryByText('이전 계정 개체')).toBeNull();expect(input()).toHaveProperty('value',currentFilters.q);
 });
});
