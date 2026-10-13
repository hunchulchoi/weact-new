import {CmsLiveFilters} from './CmsLiveFilters';
import {useId} from 'react';
import {PublicAnimalMetaBadges} from './PublicAnimalMetaBadges';
import {PublicAnimalPhoto} from './PublicAnimalPhoto';
import type {PublicAnimal,PublicAnimalTab,PublicAnimalsPage,PublicAnimalsQuery} from '@/contracts/public-animals';
import './public-animals-list.css';
const LABELS={available:'가족을 기다려요',preparing:'만남을 준비해요',adopted:'가족을 만났어요',honorary:'명예의 전당'} as const;
const SEX={male:'남아',female:'여아',unknown:'성별 확인 중'} as const;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const speciesPattern=/^[a-z][a-z0-9_-]{0,31}$/;
const queryKeys=['tab','page','q','species','sex','minAge','maxAge','minWeight','maxWeight'];
function text(value:unknown,bytes:number,scalars:number):value is string{return typeof value==='string'&&value.isWellFormed()&&[...value].length<=scalars&&new TextEncoder().encode(value).length<=bytes&&!/[\u0000-\u001f\u007f]/.test(value);}
function integer(value:unknown,min=0,max=Number.MAX_SAFE_INTEGER):value is number{return typeof value==='number'&&Number.isSafeInteger(value)&&!Object.is(value,-0)&&value>=min&&value<=max;}
function kg(value:unknown):value is number{return typeof value==='number'&&Number.isFinite(value)&&!Object.is(value,-0)&&value>=0&&value<=999.999&&/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,3})?$/.test(String(value));}
function date(value:string):boolean{return /^(?!0000)[0-9]{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;}
function valid(page:PublicAnimalsPage):boolean{
 if(!page||!Object.hasOwn(LABELS,page.tab)||!integer(page.page,1,41667)||page.perPage!==24||!integer(page.total)||typeof page.hasMore!=='boolean'||!Array.isArray(page.items)||page.items.length>24)return false;
 const offset=(page.page-1)*24;if(page.items.length!==Math.min(24,Math.max(0,page.total-offset))||page.hasMore!==(offset+page.items.length<page.total))return false;
 const ids=new Set<string>();return page.items.every(item=>{
  if(!item||typeof item.publicId!=='string'||!UUID.test(item.publicId)||ids.has(item.publicId)||!text(item.name,480,120)||item.name===''||typeof item.species!=='string'||!speciesPattern.test(item.species)||!Object.hasOwn(SEX,item.sex)||!['neutered','intact','scheduled','unknown'].includes(item.neuterStatus))return false;
  if((item.breedLabel!==null&&!text(item.breedLabel,256,64))||(item.sizeLabel!==null&&!text(item.sizeLabel,256,64))||!['exact','month','year','estimated','unknown'].includes(item.birthPrecision)||(item.birthDate!==null&&(typeof item.birthDate!=='string'||!date(item.birthDate)))||(item.birthDate===null)!==(item.birthPrecision==='unknown'))return false;
  if(item.birthDate!==null&&((item.birthPrecision==='month'&&!item.birthDate.endsWith('-01'))||(item.birthPrecision==='year'&&!item.birthDate.endsWith('-01-01'))))return false;
  if((item.ageMonths!==null&&!integer(item.ageMonths))||(item.weightKg!==null&&(!kg(item.weightKg)||item.weightKg===0))||!['available','adopted'].includes(item.adoptionStatus)||!['open','under_review','closed'].includes(item.applicationStatus)||typeof item.isHallOfFame!=='boolean')return false;
  const tab=item.isHallOfFame?'honorary':item.adoptionStatus==='adopted'?'adopted':item.applicationStatus==='open'?'available':'preparing';if(tab!==page.tab)return false;ids.add(item.publicId);return true;
 });
}
function currentQuery(page:PublicAnimalsPage,input:PublicAnimalsQuery|undefined):PublicAnimalsQuery{
 if(input===undefined)return {tab:page.tab,page:page.page,q:'',species:null,sex:null,minAge:null,maxAge:null,minWeight:null,maxWeight:null};
 const fail=():never=>{throw new Error('공개 목록 조건을 확인할 수 없습니다.');};
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.getPrototypeOf(input)!==Object.prototype||Object.keys(input).length!==queryKeys.length||Object.keys(input).some(key=>!queryKeys.includes(key))||input.tab!==page.tab||input.page!==page.page)fail();
 const trim=(value:string)=>value.replace(/^[ \t\n\r\v\0]+|[ \t\n\r\v\0]+$/g,'');
 const q=typeof input.q==='string'?trim(input.q):fail();if(!text(q,480,120))fail();
 const species=input.species===null?null:typeof input.species==='string'?trim(input.species):fail();if(species!==null&&!speciesPattern.test(species))fail();
 const sex=input.sex===null?null:typeof input.sex==='string'?trim(input.sex):fail();if(sex!==null&&!Object.hasOwn(SEX,sex))fail();
 if((input.minAge!==null&&!integer(input.minAge,0,65535))||(input.maxAge!==null&&!integer(input.maxAge,0,65535))||(input.minWeight!==null&&!kg(input.minWeight))||(input.maxWeight!==null&&!kg(input.maxWeight))||(input.minAge!==null&&input.maxAge!==null&&input.minAge>input.maxAge)||(input.minWeight!==null&&input.maxWeight!==null&&input.minWeight>input.maxWeight))fail();
 return {...input,q,species,sex:sex as PublicAnimalsQuery['sex']};
}
function pilotUrl(query:PublicAnimalsQuery,tab:PublicAnimalTab,page:number):string{
 const params=new URLSearchParams({tab,page:String(page)});if(query.q!=='')params.set('q',query.q);if(query.species!==null)params.set('species',query.species);if(query.sex!==null)params.set('sex',query.sex);
 for(const[native,key]of[['min_age','minAge'],['max_age','maxAge'],['min_weight','minWeight'],['max_weight','maxWeight']] as const)if(query[key]!==null)params.set(native,String(query[key]));return '/public/animals?'+params;
}
function AnimalCard({item,tab,showPhotos}:{item:PublicAnimal;tab:PublicAnimalTab;showPhotos:boolean}){
 const heading=useId();
 return <article className="weact-public-animals__card" aria-labelledby={heading}>
  <p className="weact-public-animals__placement"><span>공개 분류</span> <strong>{LABELS[tab]}</strong></p>
  <h2 id={heading}><a href={(showPhotos?'/public/animals/':'/?animal=')+item.publicId}>{item.name}</a></h2>
  {showPhotos&&<PublicAnimalPhoto publicId={item.publicId} variant="card_320" priority/>}
  <PublicAnimalMetaBadges className="weact-public-animals__badges" species={item.species} sex={item.sex} weightKg={item.weightKg}/>
 </article>;
}
export type PublicAnimalsListProps={page:PublicAnimalsPage;query?:PublicAnimalsQuery;showPhotos?:boolean};
/** Pure ordered public view. This plain receipt does not authorize photos or applications. */
export function PublicAnimalsList({page,query,showPhotos=false}:PublicAnimalsListProps){
 if(!valid(page))return <p role="alert">공개된 친구 목록을 확인할 수 없습니다.</p>;
 const current=currentQuery(page,query),previous=page.page>1,next=page.hasMore&&page.page<41667;
 return <section className="weact-public-animals" aria-label="입양 친구 목록">
  <header className="weact-public-animals__header"><span className="weact-public-animals__eyebrow">입양하기</span><h1>새로운 가족을 만나는 일.</h1><p>입양은 서로의 삶을 알아가는 과정에서 시작됩니다.</p></header>
  <nav className="weact-public-animals__tabs" aria-label="친구 분류">{(Object.keys(LABELS) as PublicAnimalTab[]).map(tab=><a key={tab} href={pilotUrl(current,tab,1)} aria-current={tab===page.tab?'page':undefined}>{LABELS[tab]}</a>)}</nav>
  <CmsLiveFilters action="/public/animals" showLabels fields={[
   {name:'q',label:'이름으로 검색',value:current.q},
   {name:'tab',label:'입양 상태',value:current.tab,options:Object.entries(LABELS).map(([value,label])=>({value,label}))},
   {name:'species',label:'동물 종류',value:current.species??'',options:[{value:'',label:'전체 종류'},{value:'dog',label:'개'},{value:'cat',label:'고양이'},{value:'rabbit',label:'토끼'},{value:'goat',label:'염소'}]},
   {name:'sex',label:'성별',value:current.sex??'',options:[{value:'',label:'전체 성별'},{value:'male',label:'남아'},{value:'female',label:'여아'}]},
   {name:'min_age',label:'최소 나이 (개월)',type:'number',min:0,max:65535,step:1,value:current.minAge===null?'':String(current.minAge)},
   {name:'max_age',label:'최대 나이 (개월)',type:'number',min:0,max:65535,step:1,value:current.maxAge===null?'':String(current.maxAge)},
   {name:'min_weight',label:'최소 체중 (kg)',type:'number',min:0,max:999.999,step:0.001,value:current.minWeight===null?'':String(current.minWeight)},
   {name:'max_weight',label:'최대 체중 (kg)',type:'number',min:0,max:999.999,step:0.001,value:current.maxWeight===null?'':String(current.maxWeight)},
  ]}/><a className="button" href="/public/animals">필터 초기화</a>
  <div className="weact-public-animals__count"><p>총 {page.total}명</p><p>이름 가나다 순</p></div>
  {page.items.length===0?<p className="weact-public-animals__empty">조건에 맞는 친구가 아직 없어요. 다른 조건으로 찾아보세요.</p>:<div className="weact-public-animals__grid">{page.items.map(item=><AnimalCard key={item.publicId} item={item} tab={page.tab} showPhotos={showPhotos}/>)}</div>}
  <nav className="weact-public-animals__pagination" aria-label="친구 목록 페이지">
   {previous?<a href={pilotUrl(current,page.tab,page.page-1)}>이전 페이지</a>:<span aria-disabled="true">이전 페이지</span>}
   <span aria-current="page">{page.page} 페이지</span>
   {next?<a href={pilotUrl(current,page.tab,page.page+1)}>다음 페이지</a>:<span aria-disabled="true">다음 페이지</span>}
  </nav>
 </section>;
}
