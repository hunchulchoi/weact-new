import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {PublicSearchResults} from '@/components/PublicSearchResults';
import {loadPublicSearchPage,parsePublicSearchPageQuery} from '@/server/public-search-page';
import {publicSiteOrigin} from '@/server/public-site-origin';
export const dynamic='force-dynamic';
type Props={searchParams?:Promise<Record<string,string|string[]|undefined>>};
const robots={index:false,follow:false,googleBot:{index:false,follow:false}};
async function receipt(props:Props){
 let query;try{query=parsePublicSearchPageQuery(props.searchParams?await props.searchParams:{});}catch{notFound();}
 const result=await loadPublicSearchPage(query.q,query.page);if(result.kind==='not-found')notFound();return {query,result};
}
export async function generateMetadata(props:Props={}):Promise<Metadata>{
 const {result}=await receipt(props);
 if(result.kind!=='ready')return {title:{absolute:'검색 결과 · 위액트'},description:'검색을 다시 시도해 주세요.',robots,alternates:{canonical:null},openGraph:null};
 const page=result.page,title=page.query+' 검색 결과 · 위액트',description=page.query+' 검색 결과 '+page.page+' 페이지',canonical=publicSiteOrigin()+'/?'+new URLSearchParams({view:'search',q:page.query,page:String(page.page)});
 return {title:{absolute:title},description,robots,alternates:{canonical},openGraph:{type:'website',title,description,url:canonical}};
}
/** Read-only isolated SSR pilot. Friendly 409/503 failures render ordinary
 * HTML200, not arbitrary upstream HTTP status parity.
 */
export default async function PublicSearchPageRoute(props:Props={}){
 const {query,result}=await receipt(props);
 if(result.kind==='ready')return <main id="main"><PublicSearchResults page={result.page} pilotLinks/></main>;
 const message=result.kind==='changed'?'검색 결과가 변경되었습니다. 다시 검색해 주세요.':'검색을 잠시 사용할 수 없습니다. 다시 시도해 주세요.';
 return <main id="main" className="entry"><h1>검색 결과</h1><p role="status">{message}</p><a className="button" href={'/public/search?'+new URLSearchParams({q:query.q,page:String(query.page)})}>다시 검색하기</a><p><a href="/">처음으로 돌아가기</a></p></main>;
}
