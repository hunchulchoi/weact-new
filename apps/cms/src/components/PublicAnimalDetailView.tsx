import {publicDisplayText,animalSpeciesLabel} from '@/lib/public-display-text';
import {useId} from 'react';
import {publicPilotLink} from '@/lib/public-pilot-link';
import type {PublicAnimalGalleryMetadata} from '@/contracts/public-animal-gallery';
import {PublicAnimalGallery} from './PublicAnimalGallery';
import {PublicAnimalPhoto} from './PublicAnimalPhoto';
import type {PublicAnimalDetail} from '@/contracts/public-animal-detail';
import './public-animal-detail-view.css';

const SPECIES={dog:'개',cat:'고양이',rabbit:'토끼',goat:'염소',unknown:'종류 확인 중'} as const;
const SEX={male:'남아',female:'여아',unknown:'정보 확인 중'} as const;
const NEUTER={neutered:'완료',intact:'미완료',scheduled:'예정',unknown:'정보 확인 중'} as const;
const ADOPTION={available:'미입양',adopted:'입양 완료'} as const;
const APPLICATION={open:'접수 중',under_review:'검토 중',closed:'접수하지 않음'} as const;
const CLASSIFICATION={available:'가족을 기다려요',preparing:'만남을 준비해요',adopted:'가족을 만났어요',honorary:'명예의 전당'} as const;
const RELATION={rescue:'구조 이야기',update:'근황',adoption_review:'입양 후기'} as const;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const encoder=new TextEncoder();
const koreanDate=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'});
function text(value:unknown,bytes:number,scalars?:number,multiline=false):value is string{
 return typeof value==='string'&&value.isWellFormed()&&encoder.encode(value).length<=bytes&&(scalars===undefined||[...value].length<=scalars)
  &&!(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value);
}
function optional(value:unknown,bytes:number,scalars?:number,multiline=false):boolean{return value===null||text(value,bytes,scalars,multiline);}
function date(value:unknown):value is string{return typeof value==='string'&&/^(?!0000)[0-9]{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;}
function published(value:unknown):boolean{
 if(value===null)return true;if(typeof value!=='string'||!/^(?!0000)[0-9]{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.[0-9]{1,6})?$/.test(value))return false;
 const iso=value.slice(0,19).replace(' ','T')+'Z';return Number.isFinite(Date.parse(iso))&&new Date(iso).toISOString().replace('.000Z','Z')===iso&&Date.parse(iso)<=Date.now();
}
const REQUIRED=['publicId','name','species','sex','neuterStatus','breedLabel','sizeLabel','birthDate','birthPrecision','ageMonths','weightKg','adoptionStatus','applicationStatus','isHallOfFame','healthText','personalityText','careNotes','rescueBackground','rescueDate','rescueLocation','rescueProject','relatedContents'];
function valid(animal:PublicAnimalDetail):boolean{
 if(!animal||typeof animal!=='object'||Array.isArray(animal)||Object.getPrototypeOf(animal)!==Object.prototype||REQUIRED.some(key=>!Object.hasOwn(animal,key)))return false;
 if(typeof animal.publicId!=='string'||animal.publicId.length!==36||!UUID.test(animal.publicId)||!text(animal.name,480,120)||animal.name===''||typeof animal.species!=='string'||!/^[a-z][a-z0-9_-]{0,31}$/.test(animal.species)||!Object.hasOwn(SEX,animal.sex)||!Object.hasOwn(NEUTER,animal.neuterStatus)||!Object.hasOwn(ADOPTION,animal.adoptionStatus)||!Object.hasOwn(APPLICATION,animal.applicationStatus)||typeof animal.isHallOfFame!=='boolean')return false;
 if(!optional(animal.breedLabel,256,64)||!optional(animal.sizeLabel,256,64)||!['exact','month','year','estimated','unknown'].includes(animal.birthPrecision)||(animal.birthDate!==null&&!date(animal.birthDate))||(animal.birthDate===null)!==(animal.birthPrecision==='unknown'))return false;
 if(animal.birthDate!==null&&((animal.birthPrecision==='month'&&!animal.birthDate.endsWith('-01'))||(animal.birthPrecision==='year'&&!animal.birthDate.endsWith('-01-01'))))return false;
 if(animal.ageMonths!==null&&(!Number.isSafeInteger(animal.ageMonths)||Object.is(animal.ageMonths,-0)||animal.ageMonths<0))return false;
 if(animal.weightKg!==null&&(typeof animal.weightKg!=='number'||!Number.isFinite(animal.weightKg)||animal.weightKg<=0||animal.weightKg>999.999||!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,3})?$/.test(String(animal.weightKg))))return false;
 for(const field of ['healthText','personalityText','careNotes','rescueBackground'] as const)if(!optional(animal[field],65535,undefined,true))return false;
 if((animal.rescueDate!==null&&!date(animal.rescueDate))||!optional(animal.rescueLocation,1020,255)||!optional(animal.rescueProject,764,191)||!Array.isArray(animal.relatedContents)||animal.relatedContents.length>6)return false;
 const seen=new Set<string>();return animal.relatedContents.every(item=>{
  if(!item||typeof item!=='object'||typeof item.publicId!=='string'||item.publicId.length!==36||!UUID.test(item.publicId)||seen.has(item.publicId)||!text(item.title,1200)||!text(item.summary,65535,undefined,true)||!Object.hasOwn(RELATION,item.relation)||!published(item.publishedAt))return false;
  seen.add(item.publicId);return true;
 });
}
export type PublicAnimalDetailViewProps={animal:PublicAnimalDetail;showPhoto?:boolean;gallery?:PublicAnimalGalleryMetadata;pilotLinks?:boolean};
/** Current public facts only: URLs, application capability and media authority are not view props. */
export function PublicAnimalDetailView({animal,showPhoto=false,gallery,pilotLinks=false}:PublicAnimalDetailViewProps){
 const heading=useId(),factsHeading=useId(),relatedHeading=useId();
 if(!valid(animal)||(gallery!==undefined&&(!gallery||gallery.publicId!==animal.publicId)))return <p role="alert">공개된 친구 정보를 확인할 수 없습니다.</p>;
 const classification=animal.isHallOfFame?'honorary':animal.adoptionStatus==='adopted'?'adopted':animal.applicationStatus==='open'?'available':'preparing';
 const species=Object.hasOwn(SPECIES,animal.species)?SPECIES[animal.species as keyof typeof SPECIES]:animalSpeciesLabel(animal.species);
 const age=animal.ageMonths===null?'정보 확인 중':Math.floor(animal.ageMonths/12)+'살 '+animal.ageMonths%12+'개월'+(animal.birthPrecision==='exact'?'':' (추정)');
 const facts=[['동물 종류',species],['성별',SEX[animal.sex]],['나이',age],['체중',animal.weightKg===null?'정보 확인 중':animal.weightKg+' kg'],['중성화',NEUTER[animal.neuterStatus]],['품종',animal.breedLabel??'정보 확인 중'],['체격',animal.sizeLabel??'정보 확인 중'],['구조일',animal.rescueDate??'정보 확인 중'],['구조 장소',animal.rescueLocation??'정보 확인 중'],['구조 프로젝트',animal.rescueProject??'정보 확인 중'],['입양 상태',ADOPTION[animal.adoptionStatus]],['신청 상태',APPLICATION[animal.applicationStatus]]];
 const stories=[['성격과 일상',animal.personalityText],['함께 지낼 때 알아주세요',animal.careNotes],['건강 이야기',animal.healthText],['구조 이야기',animal.rescueBackground]];
 return <article className="weact-public-animal" aria-labelledby={heading}>
  <nav aria-label="친구 목록 이동" className="weact-public-animal__navigation"><a href="/public/animals"><span aria-hidden="true">←</span> 친구 목록으로 돌아가기</a></nav>
  <header className="weact-public-animal__header"><p className="weact-public-animal__classification"><span>공개 분류</span><strong>{CLASSIFICATION[classification]}</strong></p><h1 id={heading}>{animal.name}</h1></header>
  {gallery!==undefined?<PublicAnimalGallery metadata={gallery}/>:showPhoto&&<PublicAnimalPhoto publicId={animal.publicId} variant="card_640"/>}
  <section aria-labelledby={factsHeading} className="weact-public-animal__facts-section"><h2 id={factsHeading}>기본 정보</h2><dl className="weact-public-animal__facts">{facts.filter(([,value])=>value!=='정보 확인 중'&&value!=='종류 확인 중').map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></section>
  {animal.applicationStatus==='open'&&animal.adoptionStatus==='available'&&!animal.isHallOfFame&&animal.adoptionApplicationUrl&&/^https:\/\//.test(animal.adoptionApplicationUrl)&&<section className="weact-public-animal__application"><h2>{animal.name} 입양 신청</h2><p>입양 절차와 신청서를 확인하고 이 친구의 이름을 기재해 주세요.</p><a className="button button-primary" href={animal.adoptionApplicationUrl} target="_blank" rel="noopener noreferrer">{animal.name} 입양 신청하기 ↗</a></section>}
  <div className="weact-public-animal__stories">{stories.filter(([,value])=>value!==null&&value!=='').map(([label,value])=><section key={label} aria-label={label!}><h2>{label}</h2><p>{publicDisplayText(value!)}</p></section>)}</div>
  {animal.relatedContents.length>0&&<section aria-labelledby={relatedHeading} className="weact-public-animal__related"><h2 id={relatedHeading}>이 친구의 새로운 소식</h2><ul>{animal.relatedContents.map(item=><li key={item.publicId}><a href={pilotLinks===true?publicPilotLink('/?content='+item.publicId):'/?content='+item.publicId}>
   <span className="weact-public-animal__relation">{RELATION[item.relation]}</span>
   {item.title!==''&&<h3>{publicDisplayText(item.title)}</h3>}
   {item.summary!==''&&<p className="weact-public-animal__related-summary">{publicDisplayText(item.summary)}</p>}
   {item.publishedAt!==null&&<span className="weact-public-animal__date"><time dateTime={item.publishedAt.replace(' ','T')+'Z'}>{koreanDate.format(new Date(item.publishedAt.slice(0,19).replace(' ','T')+'Z'))}</time><span>한국시간 (Asia/Seoul)</span></span>}
  </a></li>)}</ul></section>}
 </article>;
}
