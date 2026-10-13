'use client';
import {animalSpeciesLabel} from '@/lib/public-display-text';
import type {ColumnDef} from '@tanstack/react-table';
import {useRouter} from 'next/navigation';
import type {CmsAnimalSort} from '@/lib/cms-animal-sort';
import type {PublicAnimalsQuery} from '@/contracts/public-animals';
import type {PublicAnimal} from '@/contracts/public-animals';
import {CmsGridThumbnail} from './CmsGridThumbnail';
import {CmsDataGrid} from './CmsDataGrid';
const columns: ColumnDef<PublicAnimal>[] = [
 {id:'photo',header:'사진',cell:({row:{original:a}})=><CmsGridThumbnail id={a.publicId} resource="animals" label={a.name} href={'/public/animals/'+a.publicId}/>},
 {accessorKey:'name',header:'이름',cell:({row})=><a href={'/public/animals/'+row.original.publicId}>{row.original.name}</a>},
 {id:'breed',header:'종·품종',cell:({row:{original:a}})=>animalSpeciesLabel(a.breedLabel??a.species)},
 {accessorKey:'sex',header:'성별',cell:({row:{original:a}})=>a.sex==='female'?'암컷':a.sex==='male'?'수컷':'미상'},
 {accessorKey:'adoptionStatus',header:'입양 상태',cell:({row:{original:a}})=>a.adoptionStatus==='adopted'?'입양 완료':'입양 대기'},
 {accessorKey:'applicationStatus',header:'신청 상태',cell:({row:{original:a}})=>a.applicationStatus==='open'?'신청 가능':a.applicationStatus==='under_review'?'심사 중':'마감'},
 {accessorKey:'ageMonths',header:'나이',cell:({row})=>row.original.ageMonths===null?'미상':row.original.ageMonths+'개월'},
 {accessorKey:'weightKg',header:'체중',cell:({row})=>row.original.weightKg===null?'미상':row.original.weightKg+'kg'},
 {id:'detail',header:'상세',cell:({row})=><a href={'/public/animals/'+row.original.publicId}>프로필 보기 ↗</a>},
];
export function CmsAnimalGrid({items,sort,query}:{items:PublicAnimal[];sort:CmsAnimalSort;query:PublicAnimalsQuery}){
 const router=useRouter();function update(value:string){const params=new URLSearchParams(window.location.search);params.set('sort',value);params.set('tab',query.tab);params.delete('page');router.replace('/admin/animals?'+params,{scroll:false});}
 return <CmsDataGrid data={items} columns={columns} serverSort={{value:sort,keys:{name:{asc:'name_asc',desc:'name_desc'},ageMonths:{asc:'age_asc',desc:'age_desc'},weightKg:{asc:'weight_asc',desc:'weight_desc'}},onChange:update}} getRowId={a=>a.publicId} label="개체 목록" emptyMessage="검색 조건에 맞는 개체가 없습니다."/>;
}
