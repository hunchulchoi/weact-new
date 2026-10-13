import {beforeEach,describe,it,expect,vi} from 'vitest';
import {render,screen,waitFor} from '@testing-library/react';
import AnimalDetailPage from '../src/app/admin/animals/[id]/page';
import {OwnedAnimalServiceError} from '../src/application/owned-animal-service';

const id='e1421946-9047-4c01-b648-994433365967';
const h=vi.hoisted(()=>({
 headers:vi.fn(),
 list:vi.fn(),
 detail:vi.fn(),
 publicAnimalDetail:vi.fn(),
}));

vi.mock('next/headers',()=>({headers:h.headers}));
vi.mock('@/server/owned-cms-animal-runtime',()=>({
 ownedCmsAnimalRuntime:{
  list:h.list,
  detail:h.detail,
 }
}));
vi.mock('@/server/cms-postgres-runtime',()=>({
 cmsPostgresRuntime:()=>({pool:{query:vi.fn()}})
}));
vi.mock('@/infrastructure/postgres-legacy-public-read-repository',()=>({
 PostgresLegacyPublicReadRepository:class{
  animalDetail=h.publicAnimalDetail;animalGallery=async()=>null;
 }
}));

const page={items:[],operations:{view:true,create:true,edit:true},asOf:'2026-10-11T00:00:00Z'};

beforeEach(()=>{
 vi.clearAllMocks();
 h.headers.mockResolvedValue(new Headers({cookie:'__Host-weact-cms='+'a'.repeat(64)}));
 h.list.mockResolvedValue(page);
});

describe('admin animal detail page',()=>{
 it('renders existing private draft directly when found',async()=>{
  h.detail.mockResolvedValueOnce({
   id,
   version:2,
   name:'초안 강아지',
   species:'dog',
   description:'임시 보호 기록',
   publication:'draft',
   updatedAt:'2026-10-11T00:00:00Z'
  });
  render(await AnimalDetailPage({params:Promise.resolve({id})}));
  expect(screen.getByRole('heading',{name:'초안 강아지'})).toBeTruthy();
  expect(screen.queryByText(/공개 개체 프로필에서 정보를 가져왔습니다/)).toBeNull();
  expect(h.publicAnimalDetail).not.toHaveBeenCalled();
 });

 it('imports public animal record into editable draft when private draft is not found',async()=>{
  h.detail.mockRejectedValueOnce(new OwnedAnimalServiceError('NOT_FOUND'));
  h.publicAnimalDetail.mockResolvedValueOnce({
   publicId:id,
   slug:'namu',
   name:'나무',
   species:'dog',
   sex:'male',
   neuterStatus:'neutered',
   breedLabel:'믹스',
   sizeLabel:'중형',
   birthDate:null,
   birthPrecision:'unknown',
   ageMonths:24,
   weightKg:10,
   adoptionStatus:'available',
   applicationStatus:'open',
   adoptionChangedAt:null,
   isHallOfFame:false,
   canApply:true,
   canFoster:false,
   healthText:'건강 양호',
   personalityText:'온순하고 사람을 좋아함',
   careNotes:null,
   rescueBackground:'시골 마당에서 구조됨',
   rescueDate:null,
   rescueLocation:'경기도',
   rescueProject:'위액트 쉼터',
   relatedContents:[],
   videos:[],
   gallery:[]
  });
  render(await AnimalDetailPage({params:Promise.resolve({id})}));
  expect(screen.getByRole('heading',{name:'나무'})).toBeTruthy();
  expect(screen.getByText(/공개 개체 프로필에서 정보를 가져왔습니다/)).toBeTruthy();
  expect((screen.getByLabelText('이름') as HTMLInputElement).value).toBe('나무');
  await waitFor(()=>expect((document.querySelector('.ProseMirror') as HTMLElement&{editor:any})?.editor.getText()).toContain('[구조 배경]\n시골 마당에서 구조됨'));
  await waitFor(()=>expect((document.querySelector('.ProseMirror') as HTMLElement&{editor:any})?.editor.getText()).toContain('[성격]\n온순하고 사람을 좋아함'));
  await waitFor(()=>expect((document.querySelector('.ProseMirror') as HTMLElement&{editor:any})?.editor.getText()).toContain('[건강 상태]\n건강 양호'));
 });

 it('renders not found message when neither draft nor public animal exists',async()=>{
  h.detail.mockRejectedValueOnce(new OwnedAnimalServiceError('NOT_FOUND'));
  h.publicAnimalDetail.mockResolvedValueOnce(null);
  render(await AnimalDetailPage({params:Promise.resolve({id})}));
  expect(screen.getByText('동물 기록을 찾을 수 없습니다.')).toBeTruthy();
  expect(screen.getByRole('link',{name:'개체 목록으로 돌아가기'}).getAttribute('href')).toBe('/admin/animals');
 });

 it('renders login entry when no session token is provided',async()=>{
  h.headers.mockResolvedValueOnce(new Headers());
  render(await AnimalDetailPage({params:Promise.resolve({id})}));
  expect(screen.getByText('로그인이 필요합니다.')).toBeTruthy();
  expect(screen.getByRole('link',{name:'CMS 계정으로 로그인'}).getAttribute('href')).toBe('/admin/login');
 });
});
