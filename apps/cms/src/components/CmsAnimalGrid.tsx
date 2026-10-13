'use client';
import {useEffect, useRef, useState, useTransition} from 'react';
import {animalSpeciesLabel} from '@/lib/public-display-text';
import type {ColumnDef} from '@tanstack/react-table';
import {useRouter} from 'next/navigation';
import type {CmsAnimalSort} from '@/lib/cms-animal-sort';
import type {PublicAnimalsQuery} from '@/contracts/public-animals';
import type {PublicAnimal} from '@/contracts/public-animals';
import {CmsGridThumbnail} from './CmsGridThumbnail';
import {CmsDataGrid} from './CmsDataGrid';

const SEX={female:'암컷',male:'수컷',unknown:'미상'} as const;
const NEUTER={neutered:'완료',intact:'미완료',scheduled:'예정',unknown:'미상'} as const;
const ADOPTION={adopted:'입양 완료',available:'입양 대기'} as const;
const APPLICATION={open:'신청 가능',under_review:'심사 중',closed:'마감'} as const;

const columns: ColumnDef<PublicAnimal>[] = [
 {id:'photo',header:'사진',cell:({row:{original:a}})=><CmsGridThumbnail id={a.publicId} resource="animals" label={a.name} href={'/public/animals/'+a.publicId}/>},
 {accessorKey:'name',header:'이름',cell:({row})=><a href={'/public/animals/'+row.original.publicId}>{row.original.name}</a>},
 {accessorKey:'species',header:'동물 종류',cell:({row:{original:a}})=>animalSpeciesLabel(a.species)},
 {id:'breed',header:'품종',cell:({row:{original:a}})=>a.breedLabel?.trim()||'미상'},
 {accessorKey:'sex',header:'성별',cell:({row:{original:a}})=>SEX[a.sex]},
 {accessorKey:'neuterStatus',header:'중성화',cell:({row:{original:a}})=>NEUTER[a.neuterStatus]},
 {id:'size',header:'체격',cell:({row:{original:a}})=>a.sizeLabel?.trim()||'미상'},
 {accessorKey:'adoptionStatus',header:'입양 상태',cell:({row:{original:a}})=>ADOPTION[a.adoptionStatus]},
 {accessorKey:'applicationStatus',header:'신청 상태',cell:({row:{original:a}})=>APPLICATION[a.applicationStatus]},
 {accessorKey:'ageMonths',header:'나이',cell:({row})=>row.original.ageMonths===null?'미상':row.original.ageMonths+'개월'},
 {accessorKey:'weightKg',header:'체중',cell:({row})=>row.original.weightKg===null?'미상':row.original.weightKg+'kg'},
 {id:'detail',header:'관리',cell:({row})=><div className="cms-data-grid__actions"><a href={'/admin/animals/'+row.original.publicId} className="cms-action-edit">기록·수정</a><a href={'/public/animals/'+row.original.publicId} target="_blank" rel="noreferrer" title="공개 프로필 새 창 열기">공개 보기 ↗</a></div>},
];

export function CmsAnimalGrid({items,sort,query}:{items:PublicAnimal[];sort:CmsAnimalSort;query:PublicAnimalsQuery}){
 const router=useRouter();
 const [,startTransition]=useTransition();
 const [nameInput,setNameInput]=useState(query.q||'');
 const searchTimeout=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const isComposing=useRef(false);

 useEffect(()=>{setNameInput(query.q||'');},[query.q]);

 function navigateWithParams(updater:(params:URLSearchParams)=>void){
  const params=new URLSearchParams(window.location.search);
  updater(params);
  params.set('tab',query.tab);
  params.delete('page');
  startTransition(()=>{
   router.replace('/admin/animals?'+params.toString(),{scroll:false});
  });
 }

 function updateSort(value:string){
  navigateWithParams(params=>params.set('sort',value));
 }

 function updateFilter(key:string,value:string){
  navigateWithParams(params=>{
   if(value)params.set(key,value);
   else params.delete(key);
  });
 }

 function handleNameChange(val:string){
  setNameInput(val);
  clearTimeout(searchTimeout.current);
  if(isComposing.current)return;
  searchTimeout.current=setTimeout(()=>{
   updateFilter('q',val.trim());
  },300);
 }

 function handleResetFilters(){
  setNameInput('');
  navigateWithParams(params=>{
   params.delete('q');
   params.delete('species');
   params.delete('sex');
  });
 }

 const hasActiveFilters=Boolean(query.q||query.species||query.sex);

 function renderFilterCell({id}:{id:string}){
  if(id==='name'){
   return (
    <div className="cms-grid-filter-wrap">
     <input
      type="search"
      className="cms-data-grid__filter-input"
      placeholder="이름 검색"
      aria-label="이름 필터"
      value={nameInput}
      onChange={e=>handleNameChange(e.target.value)}
      onCompositionStart={()=>{isComposing.current=true;}}
      onCompositionEnd={e=>{isComposing.current=false;handleNameChange((e.target as HTMLInputElement).value);}}
     />
    </div>
   );
  }
  if(id==='species'){
   return (
    <div className="cms-grid-filter-wrap">
     <select
      className="cms-data-grid__filter-select"
      aria-label="동물 종류 필터"
      value={query.species||''}
      onChange={e=>updateFilter('species',e.target.value)}
     >
      <option value="">전체 종류</option>
      <option value="dog">강아지/개</option>
      <option value="cat">고양이과/고양이</option>
      <option value="rabbit">토끼</option>
      <option value="goat">염소</option>
      <option value="unknown">기타 동물</option>
     </select>
    </div>
   );
  }
  if(id==='sex'){
   return (
    <div className="cms-grid-filter-wrap">
     <select
      className="cms-data-grid__filter-select"
      aria-label="성별 필터"
      value={query.sex||''}
      onChange={e=>updateFilter('sex',e.target.value)}
     >
      <option value="">전체 성별</option>
      <option value="female">암컷</option>
      <option value="male">수컷</option>
      <option value="unknown">성별 미상</option>
     </select>
    </div>
   );
  }
  if(id==='detail'&&hasActiveFilters){
   return (
    <div className="cms-grid-filter-wrap">
     <button
      type="button"
      className="cms-data-grid__filter-reset"
      onClick={handleResetFilters}
      title="검색 필터 초기화"
     >
      초기화 ↺
     </button>
    </div>
   );
  }
  return null;
 }

 return (
  <CmsDataGrid
   data={items}
   columns={columns}
   serverSort={{
    value:sort,
    keys:{name:{asc:'name_asc',desc:'name_desc'},ageMonths:{asc:'age_asc',desc:'age_desc'},weightKg:{asc:'weight_asc',desc:'weight_desc'}},
    onChange:updateSort
   }}
   filterCell={renderFilterCell}
   getRowId={a=>a.publicId}
   label="개체 목록"
   emptyMessage="검색 조건에 맞는 개체가 없습니다."
  />
 );
}
