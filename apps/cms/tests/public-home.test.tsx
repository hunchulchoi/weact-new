import {afterEach,describe,expect,it,vi} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import {PublicHomePage} from '@/components/PublicHomePage';

const loaders=vi.hoisted(()=>({stories:vi.fn(),animals:vi.fn()}));
vi.mock('@/server/public-stories-page',()=>({loadPublicStoriesPage:loaders.stories}));
vi.mock('@/server/public-animals-page',()=>({loadPublicAnimalsPage:loaders.animals}));

afterEach(()=>{cleanup();vi.clearAllMocks();});
const storyId='c1f25310-f478-4e61-9bc7-e3b120f153fd';
const animalId='2b93c131-1908-4b93-9f44-1492c8498bf5';
const stories={kind:'ready' as const,page:{category:'rescue' as const,layout:'feed' as const,page:1,perPage:24 as const,hasMore:false,items:[{publicId:storyId,version:'sha256:'+'a'.repeat(64),kind:'story' as const,category:'rescue' as const,title:'구조 현장에서 전하는 소식',summary:'새로운 가족을 만날 준비를 시작했습니다.',publishedAt:'2026-09-30T01:00:00Z',modifiedAt:'2026-09-30T01:00:00Z',publication:'published' as const,url:'/?content='+storyId,textOnly:true as const}]}};
const animals={kind:'ready' as const,page:{tab:'available' as const,page:1,perPage:24 as const,total:1,hasMore:false,items:[{publicId:animalId,name:'하루',species:'dog',sex:'female' as const,neuterStatus:'neutered' as const,breedLabel:null,sizeLabel:null,birthDate:'2020-01-01',birthPrecision:'year' as const,ageMonths:72,weightKg:8,adoptionStatus:'available' as const,applicationStatus:'open' as const,isHallOfFame:false,url:'/public/animals/'+animalId}]}};

describe('native public homepage',()=>{
 it('shows the WEACT home, a public search entry, native adoption/list and UUID stories',async()=>{
  loaders.stories.mockResolvedValue(stories);loaders.animals.mockResolvedValue(animals);
  const {container}=render(await PublicHomePage());
  expect(screen.getByRole('heading',{level:1,name:/우리는 생명을/})).toBeTruthy();
  expect(screen.getByRole('search')).toBeTruthy();
  expect(screen.getByRole('link',{name:/가족을 기다리는 동물 만나기/}).getAttribute('href')).toBe('/public/animals');
  expect(screen.getByRole('link',{name:/구조 현장에서 전하는 소식/}).getAttribute('href')).toBe('/?content='+storyId);
  expect(screen.getByRole('link',{name:'하루'}).getAttribute('href')).toBe('/public/animals/'+animalId);
  expect(container.querySelector('footer a[href="/admin"]')).toBeTruthy();
  expect(loaders.stories).toHaveBeenCalledWith('rescue',1);
  expect(loaders.animals).toHaveBeenCalledWith('available',1,'',null,null,null,null,null,null);
 });
 it('renders explicit empty or unavailable states without inventing public content',async()=>{
  loaders.stories.mockResolvedValue({kind:'unavailable'});loaders.animals.mockResolvedValue({kind:'not-found'});
  render(await PublicHomePage());
  expect(screen.getByText('활동 소식을 불러올 수 없습니다.')).toBeTruthy();
  expect(screen.getByText('친구 목록을 불러올 수 없습니다.')).toBeTruthy();
  expect(screen.queryByRole('link',{name:'하루'})).toBeNull();
 });
});
