import {navigationQuery} from '@/lib/navigation-query';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {PublicAnimalDetailView} from '@/components/PublicAnimalDetailView';
import {loadPublicAnimalGalleryPage} from '@/server/public-animal-gallery-page';
import {loadPublicAnimalDetailPage} from '@/server/public-animal-detail-page';
import {publicContentId} from '@/server/public-content-value';
import type {PublicAnimalDetail} from '@/contracts/public-animal-detail';
import {publicSiteOrigin} from '@/server/public-site-origin';
export const dynamic='force-dynamic';
type Props={params:Promise<{id:string}>;searchParams?:Promise<Record<string,string|string[]|undefined>>};
const robots={index:false,follow:false,googleBot:{index:false,follow:false}};
function plain(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype;}
async function receipt(props:Props){
 const params=await props.params,query=navigationQuery(props.searchParams===undefined?{}:await props.searchParams,[]);
 if(!plain(params)||Reflect.ownKeys(params).length!==1||!Object.hasOwn(params,'id')||!publicContentId(params.id)||!plain(query)||Reflect.ownKeys(query).length!==0)notFound();
 const id=params.id,detail=await loadPublicAnimalDetailPage(id);
 if(detail.kind==='not-found')notFound();
 if(detail.kind!=='ready')return {id,result:detail};
 const gallery=await loadPublicAnimalGalleryPage(id);
 // A same-request public withdrawal must suppress the detail already read,
 // including metadata. A gallery error is a whole-page retry, not a fake photo.
 if(gallery.kind==='not-found')notFound();
 if(gallery.kind!=='ready')return {id,result:gallery};
 return {id,result:{...detail,gallery:gallery.metadata}};
}
function description(animal:PublicAnimalDetail):string{
 const species={dog:'개',cat:'고양이',rabbit:'토끼',goat:'염소',unknown:'종류 확인 중'} as const,sex={male:'남아',female:'여아',unknown:'성별 확인 중'} as const;
 const facts=[Object.hasOwn(species,animal.species)?species[animal.species as keyof typeof species]:animal.species,sex[animal.sex]];
 if(animal.ageMonths!==null)facts.push(Math.floor(animal.ageMonths/12)+'살 '+animal.ageMonths%12+'개월'+(animal.birthPrecision==='exact'?'':' (추정)'));
 if(animal.weightKg!==null)facts.push(animal.weightKg+' kg');facts.push(animal.adoptionStatus==='adopted'?'입양 완료':animal.applicationStatus==='open'?'입양 모집 중':'입양 준비 중');return facts.join(' · ');
}
export async function generateMetadata(props:Props):Promise<Metadata>{
 const {id,result}=await receipt(props);
 if(result.kind!=='ready')return {title:{absolute:'친구 정보를 불러오는 중 · 위액트'},description:'공개된 친구 정보를 다시 불러와 주세요.',robots,alternates:{canonical:null},openGraph:null};
 const animal=result.animal,canonical=publicSiteOrigin()+'/public/animals/'+id,summary=description(animal);
 return {title:{absolute:animal.name+' · 위액트'},description:summary,robots,alternates:{canonical},openGraph:{type:'website',title:animal.name,description:summary,url:canonical,images:result.gallery.photos.length?[{url:publicSiteOrigin()+'/public/animal-photos/'+id+'?variant=card_640&position=0&galleryVersion='+result.gallery.galleryVersion,width:result.gallery.photos[0]!.width,height:result.gallery.photos[0]!.height,alt:animal.name}]:[]}};
}
/** Source 409/503 retry branches render ordinary HTML200: this page cannot set
 * arbitrary HTTP status. Do not claim status parity/public root cutover.
 */
export default async function PublicAnimalDetailPage(props:Props){
 const {id,result}=await receipt(props);
 if(result.kind==='ready')return <main id="main"><PublicAnimalDetailView animal={result.animal} gallery={result.gallery} pilotLinks/></main>;
 const message=result.kind==='changed'?'친구 정보가 변경되었습니다. 다시 불러와 주세요.':'공개된 친구 정보를 잠시 불러올 수 없습니다. 다시 시도해 주세요.';
 return <main id="main" className="entry"><h1>친구 정보</h1><p role="status">{message}</p><a className="button" href={'/public/animals/'+id}>다시 불러오기</a><p><a href="/public/animals">친구 목록으로 돌아가기</a></p></main>;
}
