import {notFound} from 'next/navigation';
import {PublicHomePage} from '@/components/PublicHomePage';
import PublicStoriesPage,{generateMetadata as storiesMetadata} from './public/stories/page';
import PublicContentPage,{generateMetadata as articleMetadata} from './public/content/[id]/page';
import PublicPagePage,{generateMetadata as publicPageMetadata} from './public/pages/[page]/page';
import PublicAnimalsPage,{generateMetadata as animalsMetadata} from './public/animals/page';
import {publicRootQuery,type PublicRootQuery} from '@/server/public-root-query';
import {publicSiteOrigin} from '@/server/public-site-origin';
import {PublicPopupLayer} from '@/components/PublicPopupLayer';
import {publicAnimalsPageUrl} from '@/server/public-animals-page';

type Props={searchParams?:Promise<Record<string,string|string[]|undefined>>};
function storiesParams(category:string,page:number){return Promise.resolve({category,page:String(page)});}
function adoptParams(route:Extract<PublicRootQuery,{kind:'adopt'}>){
 const url=new URLSearchParams(publicAnimalsPageUrl(route.query).split('?')[1]??'');
 return Promise.resolve(Object.fromEntries(url.entries()));
}

export async function generateMetadata({searchParams=Promise.resolve({})}:Props){
 try{
  const route=publicRootQuery(await searchParams);
  if(route.kind==='stories')return storiesMetadata({searchParams:storiesParams(route.category,route.page)});
  if(route.kind==='article')return articleMetadata({params:Promise.resolve({id:route.id}),searchParams:Promise.resolve({})});
  if(route.kind==='page')return publicPageMetadata({params:Promise.resolve({page:route.page}),searchParams:Promise.resolve({})});
  if(route.kind==='adopt')return animalsMetadata({searchParams:adoptParams(route)});
 }catch{return {title:{absolute:'활동 소식 · 위액트'},robots:{index:false,follow:false},alternates:{canonical:null}};}
 return {title:{absolute:'함께, 생명을 지키는 일 · 위액트'},description:'구조의 순간부터 새로운 가족을 만나는 날까지, 위액트의 활동과 가족을 기다리는 동물들을 만나보세요.',robots:{index:false,follow:false},alternates:{canonical:publicSiteOrigin()+'/'},openGraph:{type:'website',title:'함께, 생명을 지키는 일 · 위액트',description:'구조의 순간부터 새로운 가족을 만나는 날까지',url:publicSiteOrigin()+'/',images:[{url:publicSiteOrigin()+'/brand/weact-share.png',alt:'WEACT'}]}};
}

export default async function HomePage({searchParams=Promise.resolve({})}:Props) {
 let route:ReturnType<typeof publicRootQuery>;try{route=publicRootQuery(await searchParams);}catch{notFound();}
 if(route.kind==='article')return <><PublicContentPage params={Promise.resolve({id:route.id})} searchParams={Promise.resolve({})}/><PublicPopupLayer/></>;
 if(route.kind==='stories')return <><PublicStoriesPage searchParams={storiesParams(route.category,route.page)}/><PublicPopupLayer/></>;
 if(route.kind==='page')return <><PublicPagePage params={Promise.resolve({page:route.page})} searchParams={Promise.resolve({})}/><PublicPopupLayer/></>;
 if(route.kind==='adopt')return <><PublicAnimalsPage searchParams={adoptParams(route)}/><PublicPopupLayer/></>;
  return <><PublicHomePage/><PublicPopupLayer/></>;
}
