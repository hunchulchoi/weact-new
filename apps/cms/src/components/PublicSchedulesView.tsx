import type {PublicSchedulesPage} from '@/contracts/public-schedules';
import './public-schedules-view.css';

const DATE=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'long',day:'numeric',weekday:'short',hour:'2-digit',minute:'2-digit',hour12:false});
function date(value:string):string{return DATE.format(new Date(value));}
export function PublicSchedulesView({page}:{page:PublicSchedulesPage}){
 return <section className="weact-public-schedules" aria-labelledby="weact-public-schedules-title">
  <header><p className="weact-public-schedules__eyebrow">MEET WEACT</p><h1 id="weact-public-schedules-title">행사 일정</h1><p>위액트와 함께하는 행사와 만남을 확인해 주세요.</p></header>
  {page.items.length===0?<p className="weact-public-schedules__empty">예정된 행사를 준비하고 있어요. 새로운 일정은 이곳에서 알려드릴게요.</p>:<ol className="weact-public-schedules__list">
   {page.items.map(item=><li key={item.id}><article>
    <p className="weact-public-schedules__date"><time dateTime={item.startsAt}>{date(item.startsAt)}</time>{item.endsAt&&<> <span aria-hidden="true">—</span> <time dateTime={item.endsAt}>{date(item.endsAt)}</time></>}</p>
    <h2>{item.title}</h2><p className="weact-public-schedules__description">{item.description}</p>{item.location&&<p className="weact-public-schedules__location"><span>장소</span>{item.location}</p>}
    {item.detailsUrl&&<a className="weact-public-schedules__link" href={item.detailsUrl} target={item.detailsUrl.startsWith('/')?undefined:'_blank'} rel={item.detailsUrl.startsWith('/')?undefined:'noopener noreferrer'}>행사 자세히 보기 <span aria-hidden="true">↗</span></a>}
   </article></li>)}
  </ol>}
 </section>;
}
