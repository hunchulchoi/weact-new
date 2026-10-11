import Link from 'next/link';
import {notFound} from 'next/navigation';
import PublicStoriesPage,{generateMetadata as storiesMetadata} from './public/stories/page';
import PublicContentPage,{generateMetadata as articleMetadata} from './public/content/[id]/page';
import {publicRootQuery} from '@/server/public-root-query';

type Props={searchParams?:Promise<Record<string,string|string[]|undefined>>};
function storiesParams(category:string,page:number){return Promise.resolve({category,page:String(page)});}

export async function generateMetadata({searchParams=Promise.resolve({})}:Props){
 try{const route=publicRootQuery(await searchParams);if(route.kind==='stories')return storiesMetadata({searchParams:storiesParams(route.category,route.page)});if(route.kind==='article')return articleMetadata({params:Promise.resolve({id:route.id}),searchParams:Promise.resolve({})});}catch{return {title:{absolute:'활동 소식 · 위액트'},robots:{index:false,follow:false},alternates:{canonical:null}};}
 return {title:{absolute:'위액트 Next CMS'},robots:{index:false,follow:false}};
}

export default async function HomePage({searchParams=Promise.resolve({})}:Props) {
 let route:ReturnType<typeof publicRootQuery>;try{route=publicRootQuery(await searchParams);}catch{notFound();}
 if(route.kind==='article')return <PublicContentPage params={Promise.resolve({id:route.id})} searchParams={Promise.resolve({})}/>;
 if(route.kind==='stories')return <PublicStoriesPage searchParams={storiesParams(route.category,route.page)}/>;
  return <main id="main" className="entry"><img className="entry-logo" src="/brand/weact-logo.svg" width="149" height="81" alt="위액트" />
    <h1>위액트의 이야기를<br />더 편하게 관리하세요.</h1>
    <p>개체 현황과 활동 소식을 확인하고 홈페이지 안내를 관리합니다.</p>
    <div className="entry-actions"><Link className="button button-primary" href="/admin/login">Next CMS 로그인</Link><a className="button" href="https://weact-new.devfor.link/">홈페이지 보기 ↗</a></div>
  </main>;
}
