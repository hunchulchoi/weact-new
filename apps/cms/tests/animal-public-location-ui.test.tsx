import type {ReactNode} from 'react';
import {afterEach,describe,it,expect,vi} from 'vitest';
import {fireEvent,render,screen,within} from '@testing-library/react';
import {AnimalPublicLocation} from '../src/components/AnimalPublicLocation';
import {AnimalWorkspace} from '../src/components/AnimalWorkspace';
import type {DomainAnimalDetail,DomainAnimalPage,DomainAnimalSummary} from '../src/contracts/domain-animals';
vi.mock('@/components/AnimalGridPhotos',()=>({AnimalGridPhotos:({children}:{children:ReactNode})=><>{children}</>,AnimalGridPhotoCell:()=> <span>사진 없음</span>}));
const id='12345678-1234-4234-8234-123456789012';
const animal:DomainAnimalSummary={id,version:1,name:'하늘',species:'dog',protection:'in_care',adoption:'available',application:'open',publication:'published',isPublic:true,publicTab:'available',updatedAt:'2026-10-10T06:00:00Z',canEdit:false};
const page:DomainAnimalPage={items:[animal],total:1,offset:0,limit:24,hasMore:false};
const detail:DomainAnimalDetail={...animal,sex:'female',notes:{breed:null,size:null,birthDate:null,rescueDate:null,rescueLocation:null,rescueProject:null,health:null,personality:null,care:null,rescueBackground:null}};
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});
describe('public placement in the animal management interface',()=>{
 it('displays a Korean placement and fixed relative public link without a fetch',()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);render(<AnimalPublicLocation animal={animal}/>);
  expect(screen.getByText('가족을 기다려요')).toBeTruthy();
  expect(screen.getByRole('link',{name:'공개 페이지 보기'}).getAttribute('href')).toBe('/?animal='+id);
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('uses an escaped row-specific accessible link name',()=>{
  render(<AnimalPublicLocation animal={animal} name="<img src=x>"/>);
  expect(screen.getByRole('link',{name:'<img src=x> 공개 페이지 보기'})).toBeTruthy();
  expect(document.querySelector('img')).toBeNull();
 });
 it('explains only observed states and never offers a hidden public link',()=>{
  render(<AnimalPublicLocation animal={{...animal,publication:'hidden',isPublic:false,publicTab:null,protection:'deceased'}}/>);
  expect(screen.getByText('공개 목록에 없음')).toBeTruthy();expect(screen.getByText('비공개 상태 · 사망 상태')).toBeTruthy();expect(screen.queryByRole('link')).toBeNull();
 });
 it('masks a previously public link immediately when receipt props become private or inconsistent',()=>{
  const view=render(<AnimalPublicLocation animal={animal}/>);
  view.rerender(<AnimalPublicLocation animal={{...animal,isPublic:false}}/>);
  expect(screen.queryByRole('link')).toBeNull();expect(screen.getByText('공개 위치 확인 필요')).toBeTruthy();
 });
 it('shows public placement in each current row without changing filters or issuing requests',()=>{
  const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);render(<AnimalWorkspace actorLabel="담당자" initialPage={page}/>);
  expect(screen.getByRole('columnheader',{name:'공개 위치'})).toBeTruthy();
  expect(screen.getByText('개체관리에는 초안·비공개 개체도 포함됩니다. 공개 위치는 홈페이지 입양 목록의 분류입니다.')).toBeTruthy();
  const row=screen.getByRole('button',{name:'하늘 상세 보기'}).closest('tr')!;
  expect(within(row).getByText('가족을 기다려요')).toBeTruthy();
  expect(within(row).getByRole('link',{name:'하늘 공개 페이지 보기'}).getAttribute('href')).toBe('/?animal='+id);
  expect(screen.getByRole('combobox',{name:'공개 목록'})).toHaveProperty('value','');expect(fetcher).not.toHaveBeenCalled();
 });
 it('never links a conflicting initial public receipt even before a client request',()=>{
  render(<AnimalWorkspace actorLabel="담당자" initialPage={{...page,items:[{...animal,protection:'deceased'}]}}/>);
  const row=screen.getByRole('button',{name:'하늘 상세 보기'}).closest('tr')!;
  expect(within(row).getByText('공개 위치 확인 필요')).toBeTruthy();expect(within(row).queryByRole('link')).toBeNull();
 });
 it('preserves the other state columns and shows the observed private placement',()=>{
  render(<AnimalWorkspace actorLabel="담당자" initialPage={{...page,items:[{...animal,publication:'draft',isPublic:false,publicTab:null}]}}/>);
  const row=screen.getByRole('button',{name:'하늘 상세 보기'}).closest('tr')!;
  for(const text of ['보호 중','입양 가능','접수 중','초안','공개 목록에 없음','초안 상태'])expect(within(row).getByText(text)).toBeTruthy();
  expect(within(row).queryByRole('link')).toBeNull();
 });
 it('reuses the placement receipt in detail without retaining an extra row public link',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json(detail)));render(<AnimalWorkspace actorLabel="담당자" initialPage={page}/>);
  fireEvent.click(screen.getByRole('button',{name:'하늘 상세 보기'}));await screen.findByRole('heading',{name:'하늘'});
  const section=screen.getByRole('region',{name:'개체 상세'});
  expect(within(section).getByText('공개 위치')).toBeTruthy();expect(within(section).getByText('가족을 기다려요')).toBeTruthy();
  expect(within(section).getAllByRole('link',{name:'공개 페이지 보기'})).toHaveLength(1);
 });
 it('clears the location and public link together with the list on authority denial',async()=>{
  vi.stubGlobal('fetch',vi.fn(async()=>Response.json({}, {status:403})));render(<AnimalWorkspace actorLabel="담당자" initialPage={page}/>);
  fireEvent.change(screen.getByRole('combobox',{name:'공개 상태'}),{target:{value:'hidden'}});await screen.findByRole('alert');
  expect(screen.queryByRole('link',{name:'하늘 공개 페이지 보기'})).toBeNull();expect(screen.queryByRole('columnheader',{name:'공개 위치'})).toBeNull();
 });
});
