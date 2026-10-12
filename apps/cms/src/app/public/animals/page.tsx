import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {PublicAnimalsList} from '@/components/PublicAnimalsList';
import {loadPublicAnimalsPage,parsePublicAnimalsPageQuery,publicAnimalsPageUrl} from '@/server/public-animals-page';
import {publicSiteOrigin} from '@/server/public-site-origin';
export const dynamic='force-dynamic';
type Props={searchParams?:Promise<Record<string,string|string[]|undefined>>};
const LABELS={available:'가족을 기다려요',preparing:'만남을 준비해요',adopted:'가족을 만났어요',honorary:'명예의 전당'} as const;
const robots={index:false,follow:false,googleBot:{index:false,follow:false}};
async function receipt(props:Props){
 let query;try{query=parsePublicAnimalsPageQuery(props.searchParams?await props.searchParams:{});}catch{notFound();}
 const {tab,page,q,species,sex,minAge,maxAge,minWeight,maxWeight}=query;
 const result=await loadPublicAnimalsPage(tab,page,q,species,sex,minAge,maxAge,minWeight,maxWeight);
 if(result.kind==='not-found')notFound();return {query,result};
}
export async function generateMetadata(props:Props={}):Promise<Metadata>{
 const {query,result}=await receipt(props);
 if(result.kind!=='ready')return {title:{absolute:'친구 목록을 불러오는 중 · 위액트'},description:'공개 친구 목록을 다시 불러와 주세요.',robots,alternates:{canonical:null},openGraph:null};
 const label=LABELS[query.tab],description=label+' '+query.page+' 페이지',canonical=publicSiteOrigin()+'/?view=adopt&'+publicAnimalsPageUrl(query).split('?')[1];
 return {title:{absolute:label+' · 위액트'},description,robots,alternates:{canonical},openGraph:{type:'website',title:label,description,url:canonical}};
}
/** Pilot only. Friendly source409/503 failures render HTML200, not status parity. */
export default async function PublicAnimalsPageRoute(props:Props={}){
 const {query,result}=await receipt(props);
 if(result.kind==='ready')return <main id="main"><PublicAnimalsList page={result.page} query={query} showPhotos/></main>;
 return <main id="main" className="entry"><h1>입양하기</h1><p role="status">{result.kind==='changed'?'친구 목록이 변경되었습니다. 다시 불러와 주세요.':'공개 친구 목록을 잠시 불러올 수 없습니다. 다시 시도해 주세요.'}</p><a className="button" href={publicAnimalsPageUrl(query)}>다시 불러오기</a><p><a href="/public/animals">첫 페이지로 돌아가기</a></p></main>;
}
