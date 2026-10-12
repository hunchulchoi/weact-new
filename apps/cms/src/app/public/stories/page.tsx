import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {PublicStoriesView} from '@/components/PublicStoriesView';
import {loadPublicStoriesPage,parsePublicStoriesPageQuery} from '@/server/public-stories-page';
import {publicSiteOrigin} from '@/server/public-site-origin';
export const dynamic='force-dynamic';
type Props={searchParams?:Promise<Record<string,string|string[]|undefined>>};
const LABELS={rescue:'구조 소식',animal_updates:'구조 동물 소식',press:'언론 보도',notice:'공지사항',report:'활동 보고'} as const;
const robots={index:false,follow:false,googleBot:{index:false,follow:false}};
async function receipt(props:Props){
 let query;try{query=parsePublicStoriesPageQuery(props.searchParams?await props.searchParams:{});}catch{notFound();}
 const result=await loadPublicStoriesPage(query.category,query.page);
 if(result.kind==='not-found')notFound();return {query,result};
}
export async function generateMetadata(props:Props={}):Promise<Metadata>{
 const {result}=await receipt(props);
 if(result.kind!=='ready')return {title:{absolute:'활동 소식을 불러오는 중 · 위액트'},description:'공개 소식 목록을 다시 불러와 주세요.',robots,alternates:{canonical:null},openGraph:null};
 const page=result.page,label=LABELS[page.category],canonical=publicSiteOrigin()+'/?view=stories&tab='+page.category+'&page='+page.page;
 return {title:{absolute:label+' · 위액트'},description:label+' '+page.page+' 페이지',robots,alternates:{canonical},openGraph:{type:'website',title:label,description:label+' '+page.page+' 페이지',url:canonical}};
}
/** Isolated pilot, with no public-root routing or layout changes. Friendly
 * 503/409 source failures render normal HTML200. Arbitrary HTTP status parity
 * remains a separate requirement before a future public-route cutover.
 */
export default async function PublicStoriesPageRoute(props:Props={}){
 const {query,result}=await receipt(props);
 if(result.kind==='ready')return <main id="main"><PublicStoriesView page={result.page} pilotLinks/></main>;
 const message=result.kind==='changed'?'소식 목록이 변경되었습니다. 다시 불러와 주세요.':'공개 소식을 잠시 불러올 수 없습니다. 다시 시도해 주세요.';
 const retry='/public/stories?'+new URLSearchParams({category:query.category,page:String(query.page)});
 return <main id="main" className="entry"><h1>활동 소식</h1><p role="status">{message}</p><a className="button" href={retry}>다시 불러오기</a><p><a href="/public/stories">첫 페이지로 돌아가기</a></p></main>;
}
