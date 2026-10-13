import {publicDisplaySummary} from '@/lib/public-display-text';
import {navigationQuery} from '@/lib/navigation-query';
import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {PublicRichContentArticle} from '@/components/PublicRichContentArticle';
import {loadPublicRichContentPage} from '@/server/public-rich-content-page';
import {publicRichContentId} from '@/server/public-rich-content-value';
import {publicSiteOrigin} from '@/server/public-site-origin';
export const dynamic='force-dynamic';
type Props={params:Promise<{id:string}>;searchParams?:Promise<Record<string,string|string[]|undefined>>};
const robots={index:false,follow:false,googleBot:{index:false,follow:false}};
async function receipt(props:Props){
 const params=await props.params,query=navigationQuery(props.searchParams?await props.searchParams:{},[]);
 if(!params||typeof params!=='object'||Array.isArray(params)||Object.getPrototypeOf(params)!==Object.prototype||Reflect.ownKeys(params).length!==1||!Object.hasOwn(params,'id')||!publicRichContentId(params.id)||!query||typeof query!=='object'||Array.isArray(query)||Object.getPrototypeOf(query)!==Object.prototype||Reflect.ownKeys(query).length!==0)notFound();
 const id=params.id;
 const result=await loadPublicRichContentPage(id);
 if(result.kind==='not-found')notFound();
 return {id,result};
}
export async function generateMetadata(props:Props):Promise<Metadata>{
 const {result}=await receipt(props);
 if(result.kind!=='ready')return {title:{absolute:'활동 소식을 불러오는 중 · 위액트'},description:'공개된 글을 다시 불러와 주세요.',robots,alternates:{canonical:null},openGraph:null};
 const content=result.content,canonical=publicSiteOrigin()+'/?content='+content.publicId;
 const description=Array.from(publicDisplaySummary(content.summary)).slice(0,200).join('');
 return {title:{absolute:content.title+' · 위액트'},description,robots,alternates:{canonical},openGraph:{type:'article',title:content.title,description,url:canonical,...(content.publishedAt===null?{}:{publishedTime:content.publishedAt}),modifiedTime:content.modifiedAt}};
}
/** The pilot keeps existing public root URLs and routing untouched.
 * Friendly 503/409 source failures render ordinary HTML, not those HTTP status
 * codes: Next page components cannot set arbitrary response statuses. A future
 * public cutover must resolve that distinction before claiming HTTP parity.
 */
export default async function PublicContentPage(props:Props){
 const {id,result}=await receipt(props);
 if(result.kind==='ready')return <main id="main"><PublicRichContentArticle content={result.content} showPhoto={result.showPhoto} inlinePhotos={result.inlinePhotos} ownedPhotos={result.ownedPhotos}/></main>;
 const message=result.kind==='changed'?'글이 변경되었습니다. 다시 불러와 주세요.':'공개된 글을 잠시 불러올 수 없습니다. 다시 시도해 주세요.';
 return <main id="main" className="entry"><h1>활동 소식</h1><p role="status">{message}</p><a className="button" href={'/public/content/'+id}>다시 불러오기</a><p><a href="/public/stories?category=rescue&page=1">활동 소식으로 돌아가기</a></p></main>;
}
