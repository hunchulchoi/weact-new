'use client';
import type {ColumnDef} from '@tanstack/react-table';
import type {PublicAnimal} from '@/contracts/public-animals';
import {CmsDataGrid} from './CmsDataGrid';
const columns: ColumnDef<PublicAnimal>[] = [
 {accessorKey:'name',header:'이름',cell:({row})=><a href={'/public/animals/'+row.original.publicId}>{row.original.name}</a>},
 {id:'breed',header:'종·품종',cell:({row:{original:a}})=>a.breedLabel??(a.species==='dog'?'강아지':a.species==='cat'?'고양이':a.species)},
 {accessorKey:'sex',header:'성별',cell:({row:{original:a}})=>a.sex==='female'?'암컷':a.sex==='male'?'수컷':'미상'},
 {accessorKey:'adoptionStatus',header:'입양 상태',cell:({row:{original:a}})=>a.adoptionStatus==='adopted'?'입양 완료':'입양 대기'},
 {accessorKey:'applicationStatus',header:'신청 상태',cell:({row:{original:a}})=>a.applicationStatus==='open'?'신청 가능':a.applicationStatus==='under_review'?'심사 중':'마감'},
 {id:'detail',header:'상세',cell:({row})=><a href={'/public/animals/'+row.original.publicId}>프로필 보기 ↗</a>},
];
export function CmsAnimalGrid({items}:{items:PublicAnimal[]}){return <CmsDataGrid data={items} columns={columns} getRowId={a=>a.publicId} label="개체 목록" emptyMessage="검색 조건에 맞는 개체가 없습니다."/>;}
