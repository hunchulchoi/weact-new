'use client';
import {EMPTY_ANIMAL_FILTERS,type DomainAnimalFilters} from '@/contracts/domain-animals';
import {animalGridUrl} from '@/lib/animal-grid-navigation';
import './animal-filter-summary.css';

type FilterKey=Exclude<keyof DomainAnimalFilters,'offset'>;
type Props={filters:DomainAnimalFilters;disabled?:boolean;onChange:(next:DomainAnimalFilters,removed:FilterKey|null)=>void};
const fields=[
 {key:'protection',label:'보호 상태',values:{in_care:'보호 중',deceased:'사망'}},
 {key:'adoption',label:'입양 상태',values:{available:'입양 가능',adopted:'입양 완료'}},
 {key:'application',label:'입양 신청 상태',values:{open:'접수 중',under_review:'심사 중',closed:'마감'}},
 {key:'publication',label:'공개 상태',values:{draft:'초안',published:'공개',hidden:'비공개',archived:'보관'}},
 {key:'publicTab',label:'공개 목록',values:{available:'가족을 기다려요',preparing:'입양 준비 중',adopted:'입양 완료',honorary:'명예의 전당'}},
] as const;

/** Applied navigation only. Draft input and authoritative list reads belong to the parent. */
export function AnimalFilterSummary({filters,disabled=false,onChange}:Props){
 try{animalGridUrl({filters,id:null});}catch{return null;}
 const active:Array<{key:FilterKey;label:string;value:string}>=[];
 if(filters.q!=='')active.push({key:'q',label:'이름 검색',value:'“'+filters.q+'”'});
 for(const field of fields){const value=filters[field.key];if(value!=='')active.push({key:field.key,label:field.label,value:(field.values as Record<string,string>)[value]!});}
 if(active.length===0)return null;
 const remove=(key:FilterKey|null)=>{
  if(disabled)return;
  onChange(key===null?{...EMPTY_ANIMAL_FILTERS}:{...filters,[key]:'',offset:0},key);
 };
 return <section className="animal-filter-summary" aria-label="적용된 검색 조건">
  <h2>적용된 검색 조건</h2>
  <ul>{active.map(({key,label,value})=><li key={key}><button type="button" data-animal-filter-action="remove" aria-label={label+' 조건 해제'} disabled={disabled} onClick={()=>remove(key)}><span>{label}: {value}</span><span aria-hidden="true">×</span></button></li>)}</ul>
  <button type="button" className="animal-filter-summary__reset" data-animal-filter-action="reset" aria-label="조건 모두 해제" disabled={disabled} onClick={()=>remove(null)}>조건 모두 해제</button>
 </section>;
}
