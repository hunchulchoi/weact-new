import type {PublicSchedule} from '@/contracts/public-schedules';
import './public-schedules-view.css';
const date=(value:string|null)=>value===null?'일정 미정':new Intl.DateTimeFormat('ko-KR',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Seoul'}).format(new Date(value));
export function PublicSchedulesView({items,asOf}:{items:PublicSchedule[];asOf:string}){
 return <main id="main" className="public-schedules"><header><p>WEACT CALENDAR</p><h1>행사 일정</h1><p>위액트의 행사와 참여 일정을 확인해 보세요.</p></header><p className="public-schedules__asof">기준 시각 <time dateTime={asOf}>{date(asOf)}</time> · Asia/Seoul</p>
  {items.length===0?<p className="public-schedules__empty">예정된 공개 일정이 없습니다.</p>:<ol className="public-schedules__list">{items.map(item=><li key={item.id}><article><h2>{item.title}</h2><p className="public-schedules__time"><time dateTime={item.startsAt??undefined}>{date(item.startsAt)}</time>{item.endsAt&&<> – <time dateTime={item.endsAt}>{date(item.endsAt)}</time></>}</p>{item.location&&<p>{item.location}</p>}{item.description&&<p className="public-schedules__description">{item.description}</p>}{item.detailsUrl&&<a href={item.detailsUrl} target="_blank" rel="noopener noreferrer">일정 자세히 보기 <span aria-hidden="true">↗</span></a>}</article></li>)}</ol>}
 </main>;
}
