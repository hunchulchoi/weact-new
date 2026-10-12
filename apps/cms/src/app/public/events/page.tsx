import type {Metadata} from 'next';
import {PublicSchedulesView} from '@/components/PublicSchedulesView';
import {loadPublicSchedules} from '@/server/public-schedules';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'행사 일정 · 위액트',description:'위액트의 행사와 참여 일정을 확인해 보세요.',robots:{index:false,follow:false},alternates:{canonical:'https://weact-new.devfor.link/public/events'}};
export default async function PublicEventsPage(){
 const result=await loadPublicSchedules();
 if(result.kind==='ready')return <PublicSchedulesView items={result.items} asOf={result.asOf}/>;
 return <main id="main" className="entry"><h1>행사 일정</h1><p role="status">공개 일정을 잠시 불러올 수 없습니다. 다시 시도해 주세요.</p><a className="button" href="/public/events">다시 불러오기</a></main>;
}
