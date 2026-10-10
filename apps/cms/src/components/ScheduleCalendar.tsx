'use client';
import {useRef,useState,type KeyboardEvent} from 'react';
import type {SchedulePage,ScheduleRecord} from '@/contracts/schedules';
import {scheduleCalendarModel,scheduleCalendarMonth,scheduleCalendarMoveMonth} from '@/lib/schedule-calendar';
import {scheduleUtcToLocal} from '@/lib/schedule-time';
import './schedule-calendar.css';
const FORMAT=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const PUBLICATION={draft:'초안',enabled:'사용',stopped:'중단'};
function phase(record:ScheduleRecord,asOf:string):string{return !record.startsAt||!record.endsAt?'일정 미정':asOf<record.startsAt?'예약':asOf>=record.endsAt?'종료':'진행 중';}
export type ScheduleCalendarProps={page:SchedulePage;onPreview:(record:ScheduleRecord,trigger:HTMLElement)=>void;onEdit?:(record:ScheduleRecord)=>void};
function dateLabel(month:string,day:number):string{const [year,n]=month.split('-').map(Number);return year+'년 '+n+'월 '+day+'일';}
function agenda(items:ScheduleRecord[],props:ScheduleCalendarProps){
 return <ul className="schedule-calendar__agenda-list">{items.map(item=><li key={item.id}>
  <div><h4>{item.title}</h4><span className={'schedule-calendar__badge schedule-calendar__badge--'+item.publication}>{PUBLICATION[item.publication]}</span><span className="schedule-calendar__phase" aria-label="일정 기간 상태">기간: {phase(item,props.page.asOf)}</span>{item.location!==null&&<p>장소: {item.location}</p>}
   {item.startsAt&&item.endsAt&&<p className="schedule-calendar__period"><time dateTime={item.startsAt}>{FORMAT.format(new Date(item.startsAt))}</time><span> ~ </span><time dateTime={item.endsAt}>{FORMAT.format(new Date(item.endsAt))}</time></p>}
  </div><div className="schedule-calendar__record-actions">
   {props.page.operations.edit&&props.onEdit&&<button type="button" aria-label={item.title+' 편집'} onClick={()=>props.onEdit?.(item)}>편집</button>}
   <button type="button" aria-label={item.title+' 미리보기'} onClick={event=>props.onPreview(item,event.currentTarget)}>미리보기</button>
  </div>
 </li>)}</ul>;
}
function Calendar(props:ScheduleCalendarProps){
 const sourceMonth=scheduleCalendarMonth(props.page.asOf),sourceDay=Number(scheduleUtcToLocal(props.page.asOf).split('T')[0].split('-')[2]);
 const [month,setMonth]=useState(sourceMonth),[selected,setSelected]=useState(sourceDay),[error,setError]=useState(false),refs=useRef(new Map<number,HTMLButtonElement>());
 const model=scheduleCalendarModel(props.page,month),label=dateLabel(month,selected),items=model.days[selected-1]?.items??[],previous=scheduleCalendarMoveMonth(month,-1),next=scheduleCalendarMoveMonth(month,1);
 function change(value:string){try{scheduleCalendarModel(props.page,value);setMonth(value);setSelected(value===sourceMonth?sourceDay:1);setError(false);}catch{setError(true);}}
 function keyboard(event:KeyboardEvent<HTMLButtonElement>,day:number){
  const current=model.days[day-1];let target:number|undefined;
  if(event.key==='ArrowLeft')target=day-1;else if(event.key==='ArrowRight')target=day+1;else if(event.key==='ArrowUp')target=day-7;else if(event.key==='ArrowDown')target=day+7;else if(event.key==='Home')target=day-current.weekDay;else if(event.key==='End')target=day+6-current.weekDay;
  if(target===undefined)return;event.preventDefault();target=Math.min(model.days.length,Math.max(1,target));setSelected(target);refs.current.get(target)?.focus();
 }
 return <section className="schedule-calendar" aria-label="월별 일정">
  <div className="schedule-calendar__heading"><h2>{model.title}</h2><div className="schedule-calendar__navigation">
   <button type="button" aria-label="이전 달" disabled={!previous} onClick={()=>previous&&change(previous)}>이전 달</button>
   <button type="button" onClick={()=>change(sourceMonth)}>이번 달</button>
   <button type="button" aria-label="다음 달" disabled={!next} onClick={()=>next&&change(next)}>다음 달</button>
   <label>조회 월<input type="month" min="0001-01" max="10000-01" value={month} onChange={event=>change(event.target.value)}/></label>
  </div></div>
  <p className="schedule-calendar__scope">조회된 {props.page.items.length}개 일정 기준</p><p className="schedule-calendar__help">한국시간 · Asia/Seoul · UTC+09:00. 종료 시각은 일정 기간에 포함하지 않습니다.</p>
  {error&&<p role="alert">조회할 월을 확인해 주세요.</p>}
  <div className="schedule-calendar__weekdays" aria-hidden="true">{['일','월','화','수','목','금','토'].map(day=><span key={day}>{day}</span>)}</div>
  <ol className="schedule-calendar__days" aria-label={model.title+' 날짜'}>
   {Array.from({length:model.days[0].weekDay},(_,index)=><li className="schedule-calendar__blank" key={'blank-'+index} aria-hidden="true"/>)}
   {model.days.map(day=><li key={day.date}><button type="button" ref={element=>{if(element)refs.current.set(day.day,element);else refs.current.delete(day.day);}} aria-label={dateLabel(month,day.day)+', 일정 '+day.items.length+'개'} aria-pressed={selected===day.day} tabIndex={selected===day.day?0:-1} onClick={()=>setSelected(day.day)} onKeyDown={event=>keyboard(event,day.day)}>
    <span className="schedule-calendar__day-number">{day.day}</span>{day.items.length>0&&<span className="schedule-calendar__count">{day.items.length}개</span>}
   </button></li>)}
  </ol>
  <section className="schedule-calendar__agenda" aria-label={label+' 일정'}><h3>{label} 일정</h3>{items.length?agenda(items,props):<p className="schedule-calendar__empty">조회된 일정 중 이 날짜에 해당하는 일정이 없습니다.</p>}</section>
  {model.undated.length>0&&<section className="schedule-calendar__undated" aria-label="날짜 미정 일정"><h3>날짜 미정 일정</h3>{agenda(model.undated,props)}</section>}
 </section>;
}
/** State belongs to this exact received page. Replacing it drops previous private selection before render. */
export function ScheduleCalendar(props:ScheduleCalendarProps){
 try{scheduleCalendarModel(props.page,scheduleCalendarMonth(props.page.asOf));}catch{return <p role="alert">일정 날짜를 확인할 수 없습니다. 목록을 다시 불러와 주세요.</p>;}
 return <CalendarScope {...props}/>;
}
function CalendarScope(props:ScheduleCalendarProps){
 const [owner,setOwner]=useState(props.page),[epoch,setEpoch]=useState(0);
 if(owner!==props.page){setOwner(props.page);setEpoch(epoch+1);return null;}
 return <Calendar {...props} key={epoch}/>;
}
