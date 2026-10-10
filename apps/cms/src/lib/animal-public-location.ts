import {ANIMAL_PUBLIC_TABS,ANIMAL_STATES,type DomainAnimalSummary} from '@/contracts/domain-animals';

export type AnimalPublicLocationReceipt=Pick<DomainAnimalSummary,'id'|'version'|'protection'|'adoption'|'application'|'publication'|'isPublic'|'publicTab'>;
export type AnimalPublicLocationValue={label:string;href:string|null;reasons:string[];needsReview:boolean};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LABELS={available:'가족을 기다려요',preparing:'입양 준비 중',adopted:'입양 완료',honorary:'명예의 전당'};
const UNLISTED={draft:'초안 상태',hidden:'비공개 상태',archived:'보관 상태'};

/** Presentation of the authorized native receipt only. This never grants public access. */
export function animalPublicLocation(animal:AnimalPublicLocationReceipt):AnimalPublicLocationValue{
 const review=():AnimalPublicLocationValue=>({label:'공개 위치 확인 필요',href:null,reasons:[],needsReview:true});
 if(!animal || typeof animal.id!=='string' || !UUID.test(animal.id)
  || !Number.isSafeInteger(animal.version) || animal.version<1
  || !ANIMAL_STATES.protection.includes(animal.protection) || !ANIMAL_STATES.adoption.includes(animal.adoption)
  || !ANIMAL_STATES.application.includes(animal.application) || !ANIMAL_STATES.publication.includes(animal.publication)
  || typeof animal.isPublic!=='boolean' || (animal.publicTab!==null && !ANIMAL_PUBLIC_TABS.includes(animal.publicTab)))return review();
 // Match the existing native DTO consistency checks; honorary is an explicit native override.
 const publicState=animal.publication==='published' && animal.protection==='in_care';
 if(animal.isPublic!==publicState)return review();
 if(!animal.isPublic){
  if(animal.publicTab!==null)return review();
  const reasons:string[]=[];
  if(animal.publication!=='published')reasons.push(UNLISTED[animal.publication]);
  if(animal.protection==='deceased')reasons.push('사망 상태');
  return {label:'공개 목록에 없음',href:null,reasons,needsReview:false};
 }
 const expected=animal.adoption==='adopted'?'adopted':animal.application==='open'?'available':'preparing';
 if(animal.publicTab===null || (animal.publicTab!=='honorary' && animal.publicTab!==expected))return review();
 return {label:LABELS[animal.publicTab],href:'/?animal='+animal.id,reasons:[],needsReview:false};
}
