import type {ReactNode} from 'react';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {act,fireEvent,render,screen,within} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {AnimalWorkspace} from '@/components/AnimalWorkspace';
import {ANIMAL_NOTE_KEYS} from '@/contracts/domain-animals';
import type {DomainAnimalDetail,DomainAnimalPage,DomainAnimalSummary} from '@/contracts/domain-animals';

// CP101 photo requests are covered by dedicated product integration tests; keep this suite focused on its existing navigation/editor contract.
vi.mock('@/components/AnimalGridPhotos',()=>({AnimalGridPhotos:({children}:{children:ReactNode})=><>{children}</>,AnimalGridPhotoCell:()=> <span>사진 없음</span>}));

const id='12345678-1234-4234-8234-123456789012';
const animal:DomainAnimalSummary={id,version:7,name:'하늘',species:'dog',protection:'in_care',adoption:'available',application:'under_review',publication:'draft',isPublic:false,publicTab:null,updatedAt:'2026-10-10T06:00:00Z',canEdit:false};
const page:DomainAnimalPage={items:[animal],total:26,offset:0,limit:24,hasMore:true};
const detail:DomainAnimalDetail={...animal,sex:'female',notes:Object.fromEntries(ANIMAL_NOTE_KEYS.map(key=>[key,null])) as DomainAnimalDetail['notes']};
const core=['이름','사진','보호 상태','입양 상태','입양 신청 상태','공개 상태','공개 위치','상세'];
const setup=(initialPage=page)=>render(<AnimalWorkspace actorLabel="개체 담당자" initialPage={initialPage}/>);
const table=()=>within(screen.getByRole('table',{name:'개체 목록'}));
async function open(user:ReturnType<typeof userEvent.setup>){await user.click(screen.getByRole('button',{name:'표시할 열'}));return within(screen.getByRole('group',{name:'표시할 열'}));}
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

describe('animal list optional columns',()=>{
 it('shows species and the actual modified timestamp by default and offers only those auxiliary choices',async()=>{
  const user=userEvent.setup();setup();for(const label of [...core,'종','수정일'])expect(table().getByRole('columnheader',{name:label})).toBeTruthy();
  const toggle=screen.getByRole('button',{name:'표시할 열'});expect(toggle.getAttribute('aria-expanded')).toBe('false');expect(screen.queryByRole('group',{name:'표시할 열'})).toBeNull();
  const choices=await open(user);expect(toggle.getAttribute('aria-expanded')).toBe('true');expect(document.getElementById(toggle.getAttribute('aria-controls')!)).toBe(screen.getByRole('group',{name:'표시할 열'}));
  expect(choices.getAllByRole('checkbox')).toHaveLength(2);for(const name of ['종','수정일'])expect(choices.getByRole('checkbox',{name})).toHaveProperty('checked',true);
  for(const label of [...core,'대표사진','성별'])expect(choices.queryByRole('checkbox',{name:label})).toBeNull();
  expect(screen.getByText('2026. 10. 10. 오후 03:00').getAttribute('datetime')).toBe(animal.updatedAt);
 });
 it('hides and restores species cells while preserving all existing state axes and detail actions',async()=>{
  const user=userEvent.setup();setup();const choices=await open(user);await user.click(choices.getByRole('checkbox',{name:'종'}));
  expect(table().getAllByRole('columnheader').map(header=>header.textContent)).toEqual([...core.slice(0,-1),'수정일','상세']);expect(table().getAllByRole('cell')).toHaveLength(9);expect(table().queryByText('개')).toBeNull();
  for(const value of ['하늘','보호 중','입양 가능','심사 중','초안'])expect(table().getByText(value)).toBeTruthy();expect(table().getByRole('button',{name:'하늘 상세 보기'})).toBeTruthy();
  expect(screen.queryByRole('button',{name:/수정|저장/})).toBeNull();await user.click(choices.getByRole('checkbox',{name:'종'}));expect(table().getByRole('columnheader',{name:'종'})).toBeTruthy();expect(table().getByText('개')).toBeTruthy();
 });
 it('allows both auxiliary columns to be hidden without hiding core cells and restores the timestamp',async()=>{
  const user=userEvent.setup();setup();const choices=await open(user);for(const name of ['종','수정일'])await user.click(choices.getByRole('checkbox',{name}));expect(table().getAllByRole('columnheader').map(header=>header.textContent)).toEqual(core);expect(table().getAllByRole('cell')).toHaveLength(8);expect(table().queryByText('2026. 10. 10. 오후 03:00')).toBeNull();await user.click(choices.getByRole('checkbox',{name:'수정일'}));expect(table().getByRole('columnheader',{name:'수정일'})).toBeTruthy();expect(screen.getByText('2026. 10. 10. 오후 03:00').getAttribute('datetime')).toBe(animal.updatedAt);
 });
 it('supports Enter, checkbox Space and Escape with focus restored to the toggle',async()=>{
  const user=userEvent.setup();setup();const toggle=screen.getByRole('button',{name:'표시할 열'});toggle.focus();await user.keyboard('{Enter}');const check=within(screen.getByRole('group',{name:'표시할 열'})).getByRole('checkbox',{name:'종'});check.focus();await user.keyboard(' ');
  expect(table().queryByRole('columnheader',{name:'종'})).toBeNull();await user.keyboard('{Escape}');expect(screen.queryByRole('group',{name:'표시할 열'})).toBeNull();expect(toggle.getAttribute('aria-expanded')).toBe('false');expect(document.activeElement).toBe(toggle);
 });
 it('keeps the choice across filtering and pagination without adding any query field',async()=>{
  const user=userEvent.setup();const fetcher=vi.fn(async(path:string)=>{const query=new URL(path,'https://weact-new.devfor.link').searchParams;return Response.json({...page,offset:Number(query.get('offset')),hasMore:Number(query.get('offset'))===0});});vi.stubGlobal('fetch',fetcher);setup();await user.click((await open(user)).getByRole('checkbox',{name:'종'}));
  fireEvent.change(screen.getByRole('combobox',{name:'공개 상태'}),{target:{value:'hidden'}});await screen.findByText('하늘');expect(table().queryByRole('columnheader',{name:'종'})).toBeNull();await user.click(screen.getByRole('button',{name:'다음 페이지'}));await screen.findByText('하늘');expect(table().queryByRole('columnheader',{name:'종'})).toBeNull();
  for(const [path] of fetcher.mock.calls)expect([...new URL(path,'https://weact-new.devfor.link').searchParams.keys()]).toEqual(['q','offset','protection','adoption','application','publication','publicTab']);
 });
 it('keeps the choice when opening an owner and returning to the same list',async()=>{
  vi.stubGlobal('fetch',vi.fn(async(path:string)=>Response.json(path.includes('/animals?')?page:detail)));const user=userEvent.setup();setup();await user.click((await open(user)).getByRole('checkbox',{name:'종'}));await user.click(table().getByRole('button',{name:'하늘 상세 보기'}));await screen.findByRole('heading',{name:'하늘'});expect(screen.queryByRole('button',{name:'표시할 열'})).toBeNull();await user.click(screen.getByRole('button',{name:'목록으로'}));await screen.findByRole('table',{name:'개체 목록'});expect(table().queryByRole('columnheader',{name:'종'})).toBeNull();
 });
 it.each(['loading','empty','error'] as const)('keeps column controls usable during %s and preserves the selection after retry',async state=>{
  let finish!:(response:Response)=>void;const fetcher=vi.fn(()=>new Promise<Response>(resolve=>{finish=resolve;}));vi.stubGlobal('fetch',fetcher);const user=userEvent.setup();setup();await user.click((await open(user)).getByRole('checkbox',{name:'종'}));fireEvent.change(screen.getByRole('combobox',{name:'보호 상태'}),{target:{value:'deceased'}});
  expect(screen.queryByRole('table')).toBeNull();expect(within(screen.getByRole('group',{name:'표시할 열'})).getByRole('checkbox',{name:'종'})).toHaveProperty('checked',false);
  if(state==='empty')await act(async()=>finish(Response.json({...page,items:[],total:0,hasMore:false})));
  if(state==='error')await act(async()=>finish(Response.json({error:'private detail'},{status:503})));
  if(state!=='loading')fireEvent.change(screen.getByRole('combobox',{name:'공개 상태'}),{target:{value:'published'}});
  await act(async()=>finish(Response.json(page)));expect(table().queryByRole('columnheader',{name:'종'})).toBeNull();expect(table().getByText('하늘')).toBeTruthy();
 });
 it('resets the choice and closes the options when the authenticated actor label changes',async()=>{
  let finish!:(response:Response)=>void;vi.stubGlobal('fetch',vi.fn(()=>new Promise<Response>(resolve=>{finish=resolve;})));const user=userEvent.setup();const view=setup();await user.click((await open(user)).getByRole('checkbox',{name:'종'}));view.rerender(<AnimalWorkspace actorLabel="다른 개체 담당자" initialPage={page}/>);expect(screen.queryByRole('table',{name:'개체 목록'})).toBeNull();expect(screen.queryByText('하늘')).toBeNull();expect(screen.queryByRole('group',{name:'표시할 열'})).toBeNull();await act(async()=>finish(Response.json(page)));expect(table().getByRole('columnheader',{name:'종'})).toBeTruthy();expect(screen.queryByRole('group',{name:'표시할 열'})).toBeNull();
 });
 it('does not store preferences or fetch any data when changing columns',async()=>{
  const user=userEvent.setup();const fetcher=vi.fn(),stored=vi.spyOn(Storage.prototype,'setItem');vi.stubGlobal('fetch',fetcher);setup();const choices=await open(user);await user.click(choices.getByRole('checkbox',{name:'종'}));await user.click(choices.getByRole('checkbox',{name:'종'}));expect(stored).not.toHaveBeenCalled();expect(fetcher).not.toHaveBeenCalled();expect(document.cookie).not.toMatch(/column/i);
 });
 it('uses an unknown-date placeholder instead of inventing a timestamp when no date is supplied',()=>{
  setup({...page,items:[{...animal,updatedAt:''}]});expect(table().getByText('미상')).toBeTruthy();expect(screen.getByRole('table').querySelector('time')).toBeNull();
 });
});
