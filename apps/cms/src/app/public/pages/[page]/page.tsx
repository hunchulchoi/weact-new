import {navigationQuery} from '@/lib/navigation-query';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {PublicRichPageView} from '@/components/PublicRichPageView';
import {loadPublicRichPagePage} from '@/server/public-rich-page-page';
import {publicPageSlug} from '@/server/public-page-value';
import {publicSiteOrigin} from '@/server/public-site-origin';
export const dynamic='force-dynamic';
type Props={params:Promise<{page:string}>;searchParams?:Promise<Record<string,string|string[]|undefined>>};
const robots={index:false,follow:false,googleBot:{index:false,follow:false}};
async function receipt(props:Props){
 const params=await props.params,query=navigationQuery(props.searchParams?await props.searchParams:{},[]);
 if(!params||typeof params!=='object'||Array.isArray(params)||Object.keys(params).length!==1||!Object.hasOwn(params,'page')||!publicPageSlug(params.page)||!query||typeof query!=='object'||Array.isArray(query)||Object.keys(query).length!==0)notFound();
 const page=params.page,result=await loadPublicRichPagePage(page);
 if(result.kind==='not-found')notFound();return{page,result};
}
export async function generateMetadata(props:Props):Promise<Metadata>{
 const {result,page}=await receipt(props);
 if(result.kind!=='ready')return{title:{absolute:'공개 안내 페이지 · 위액트'},description:'공개된 페이지를 다시 불러와 주세요.',robots,alternates:{canonical:null},openGraph:null};
 const content=result.content,canonical=publicSiteOrigin()+'/?view='+page,description=Array.from(content.summary).slice(0,200).join('');
 return{title:{absolute:content.title+' · 위액트'},description,robots,alternates:{canonical},openGraph:{type:'website',title:content.title,description,url:canonical}};
}
/** SSR pilot errors use friendly HTML, not arbitrary 409/503 response statuses.
 * Existing canonical root links and routing are unchanged.
 */
export default async function PublicPagePage(props:Props){
 const {page,result}=await receipt(props);
 if(result.kind==='ready')return <main id="main"><PublicRichPageView content={result.content}/></main>;
 const message=result.kind==='changed'?'페이지가 변경되었습니다. 다시 불러와 주세요.':'공개 안내 페이지를 잠시 불러올 수 없습니다. 다시 시도해 주세요.';
 return <main id="main" className="entry"><h1>공개 안내 페이지</h1><p role="status">{message}</p><a className="button" href={'/public/pages/'+page}>다시 불러오기</a><p><a href="/">위액트 홈으로 돌아가기</a></p></main>;
}
