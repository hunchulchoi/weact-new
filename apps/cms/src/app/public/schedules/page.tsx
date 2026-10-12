import type {Metadata} from 'next';
import {PublicSchedulesView} from '@/components/PublicSchedulesView';
import {loadPublicSchedules} from '@/server/public-schedules-page';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'행사 일정 · 위액트',description:'위액트 행사와 만남 일정을 확인해 주세요.',robots:{index:false,follow:false,googleBot:{index:false,follow:false}}};
export default async function PublicSchedulesPage(){
 const result=await loadPublicSchedules();
 return <main id="main">{result.kind==='ready'?<PublicSchedulesView page={result.page}/>:<section className="entry"><h1>행사 일정</h1><p role="status">일정 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.</p><a className="button" href="/public/schedules">다시 불러오기</a></section>}</main>;
}
