import {describe,expect,it,vi} from 'vitest';
import {render,screen} from '@testing-library/react';
import {CmsAnimalGrid} from '@/components/CmsAnimalGrid';
import type {PublicAnimal} from '@/contracts/public-animals';

vi.mock('next/navigation',()=>({useRouter:()=>({replace:vi.fn()})}));
vi.mock('@/components/CmsGridThumbnail',()=>({CmsGridThumbnail:({label}:{label:string})=><span>{label} 사진</span>}));

const animal=(patch:Partial<PublicAnimal>={}):PublicAnimal=>({
 publicId:'abcdef12-1234-4234-8234-123456789012',
 name:'나비',
 species:'cat',
 sex:'female',
 neuterStatus:'neutered',
 breedLabel:'코리안숏헤어',
 sizeLabel:'중형',
 birthDate:'2024-01-01',
 birthPrecision:'year',
 ageMonths:18,
 weightKg:3.5,
 adoptionStatus:'available',
 applicationStatus:'open',
 isHallOfFame:false,
 url:'/public/animals/abcdef12-1234-4234-8234-123456789012',
 ...patch,
});

describe('CmsAnimalGrid animal fact columns',()=>{
 it('shows species, breed, neuter and size as separate columns',()=>{
  render(<CmsAnimalGrid items={[animal()]} sort="name_asc" query={{tab:'available',page:1,q:'',species:null,sex:null,minAge:null,maxAge:null,minWeight:null,maxWeight:null}}/>);
  expect(screen.getByRole('columnheader',{name:'동물 종류'})).toBeTruthy();
  expect(screen.getByRole('columnheader',{name:'품종'})).toBeTruthy();
  expect(screen.getByRole('columnheader',{name:'중성화'})).toBeTruthy();
  expect(screen.getByRole('columnheader',{name:'체격'})).toBeTruthy();
  expect(screen.getByText('고양이')).toBeTruthy();
  expect(screen.getByText('코리안숏헤어')).toBeTruthy();
  expect(screen.getByText('완료')).toBeTruthy();
  expect(screen.getByText('중형')).toBeTruthy();
 });

 it('keeps species visible when breed is missing',()=>{
  render(<CmsAnimalGrid items={[animal({breedLabel:null,sizeLabel:null,neuterStatus:'unknown'})]} sort="name_asc" query={{tab:'available',page:1,q:'',species:null,sex:null,minAge:null,maxAge:null,minWeight:null,maxWeight:null}}/>);
  expect(screen.getByText('고양이')).toBeTruthy();
  expect(screen.getAllByText('미상').length).toBeGreaterThanOrEqual(2);
 });
  it('renders header filter controls for name search, species, and sex', () => {
    render(<CmsAnimalGrid items={[animal()]} sort="name_asc" query={{tab:'available',page:1,q:'나비',species:'cat',sex:'female',minAge:null,maxAge:null,minWeight:null,maxWeight:null}}/>);
    expect(screen.getByRole('searchbox',{name:'이름 필터'})).toBeTruthy();
    expect(screen.getByRole('combobox',{name:'동물 종류 필터'})).toBeTruthy();
    expect(screen.getByRole('combobox',{name:'성별 필터'})).toBeTruthy();
    expect(screen.getByRole('button',{name:'초기화 ↺'})).toBeTruthy();
  });
});
