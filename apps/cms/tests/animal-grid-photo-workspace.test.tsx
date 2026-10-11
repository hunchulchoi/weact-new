import {afterEach,describe,expect,it,vi} from 'vitest';
import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {AnimalWorkspace} from '../src/components/AnimalWorkspace';
import type {DomainAnimalDetail,DomainAnimalPage,DomainAnimalSummary} from '../src/contracts/domain-animals';

vi.mock('../src/components/PublicAnimalGallery',()=>({PublicAnimalGallery:({metadata}:{metadata:{photos:unknown[]}})=><div role="group" aria-label="승인된 공개 사진 갤러리">사진 {metadata.photos.length}장</div>}));
const id='12345678-1234-4234-8234-123456789012',other='22345678-1234-4234-8234-123456789012';
const summary:DomainAnimalSummary={id,version:7,name:'하늘',species:'dog',protection:'in_care',adoption:'available',application:'open',publication:'draft',isPublic:false,publicTab:null,updatedAt:'2026-10-10T06:00:00Z',canEdit:false};
const page:DomainAnimalPage={items:[summary,{...summary,id:other,name:'바다'}],offset:0,limit:24,total:2,hasMore:false};
const detail:DomainAnimalDetail={...summary,sex:'female',notes:{breed:null,size:null,birthDate:null,rescueDate:null,rescueLocation:null,rescueProject:null,health:null,personality:null,care:null,rescueBackground:null}};
const gallery={publicId:id,galleryVersion:'a'.repeat(64),photos:[{position:0,alt:'공개 승인된 사진',width:640,height:640}]};
afterEach(()=>{vi.restoreAllMocks();vi.unstubAllGlobals();});

describe('native animal photo workspace integration',()=>{
 it('keeps photos out of the private animal grid and loads the approved gallery from the versioned Next route in detail',async()=>{
  const fetcher=vi.fn(async(path:string)=>path.includes('/photos?')?Response.json({id,version:7,gallery}):Response.json(detail));vi.stubGlobal('fetch',fetcher);
  render(<AnimalWorkspace actorLabel="담당자" initialPage={page}/>);
  const table=screen.getByRole('table',{name:'개체 목록'});expect(within(table).getAllByRole('columnheader').map(node=>node.textContent)).not.toContain('사진');
  expect(fetcher).not.toHaveBeenCalled();expect(table.querySelectorAll('img')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button',{name:'표시할 열'}));expect(screen.queryByRole('checkbox',{name:'사진'})).toBeNull();
  fireEvent.click(screen.getByRole('button',{name:'하늘 상세 보기'}));await screen.findByRole('heading',{name:'하늘'});
  fireEvent.click(screen.getByRole('button',{name:'사진 불러오기'}));expect(await screen.findByRole('group',{name:'승인된 공개 사진 갤러리'})).toBeTruthy();
  await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(2));
  expect(fetcher.mock.calls.map(([path])=>path)).toEqual(['/api/cms/animals/'+id,'/api/cms/animals/'+id+'/photos?version=7']);
  expect(fetcher.mock.calls.some(([path])=>String(path).includes('/thumbnails')||String(path).includes('/photos/'))).toBe(false);
 });

 it('shows an empty gallery when the native route has no published rights-approved photo',async()=>{
  vi.stubGlobal('fetch',vi.fn(async(path:string)=>path.includes('/photos?')?Response.json({id,version:7,gallery:null}):Response.json(detail)));
  render(<AnimalWorkspace actorLabel="담당자" initialPage={{...page,items:[summary]}}/>);fireEvent.click(screen.getByRole('button',{name:'하늘 상세 보기'}));await screen.findByRole('heading',{name:'하늘'});fireEvent.click(screen.getByRole('button',{name:'사진 불러오기'}));
  expect(await screen.findByText('공개 권리가 확인된 사진이 없습니다.')).toBeTruthy();
 });
});
