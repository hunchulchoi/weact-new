'use client';
import {useId,useRef,useState} from 'react';
import type {KeyboardEvent} from 'react';
import type {PopupPage,PopupRecord} from '@/contracts/popups';
import {popupExposure} from '@/lib/popup-exposure';
import './popup-exposure-overview.css';
const FORMAT=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
type Props={page:PopupPage;disabled?:boolean;onPreview:(record:PopupRecord,trigger:HTMLButtonElement)=>void;onEdit?:(record:PopupRecord)=>void};
export function PopupExposureOverview({page,disabled=false,onPreview,onEdit}:Props){
 const [selection,setSelection]=useState({page,index:0});
 const buttons=useRef<Array<HTMLButtonElement|null>>([]),titleId=useId();
 if(selection.page!==page)setSelection({page,index:0});
 const index=selection.page===page?selection.index:0;
 let model:ReturnType<typeof popupExposure>;
 try{model=popupExposure(page);}catch{return <p role="alert">노출 기간을 표시하지 못했습니다. 목록을 새로 불러와 주세요.</p>;}
 const day=model.days[index]!;
 function select(next:number,focus=false){if(disabled)return;setSelection({page,index:next});if(focus)buttons.current[next]?.focus();}
 function key(event:KeyboardEvent<HTMLButtonElement>,current:number){const next=event.key==='ArrowRight'?Math.min(6,current+1):event.key==='ArrowLeft'?Math.max(0,current-1):event.key==='Home'?0:event.key==='End'?6:null;if(next!==null){event.preventDefault();select(next,true);}}
 return <section className="popup-exposure" aria-label="팝업 노출 기간">
  <h2>노출 기간</h2>
  <p className="popup-exposure__help">조회된 {page.items.length}개 팝업 기준 · 기준 시각 <time dateTime={page.asOf}>{FORMAT.format(new Date(page.asOf))}</time> · Asia/Seoul · UTC+09:00</p>
  <p className="popup-exposure__help">기준일을 포함한 7일입니다. 사용 상태의 팝업만 표시하며, 종료 시각부터는 노출 대상이 아닙니다.</p>
  <p className="popup-exposure__help">노출 대상 제외: 초안 {model.excluded.draft}개 · 중단 {model.excluded.stopped}개</p>
  <div className="popup-exposure__days" role="group" aria-label="노출 날짜 선택">{model.days.map((value,i)=><button type="button" key={value.date} ref={element=>{buttons.current[i]=element;}} aria-label={value.label+' 노출 기간'} aria-pressed={i===index} aria-controls={titleId} tabIndex={i===index?0:-1} disabled={disabled} onClick={()=>select(i)} onKeyDown={event=>key(event,i)}><span>{value.date.slice(-5).replace('-','.')}</span><span>{value.weekday}</span><span className="popup-exposure__count">{value.items.length}개</span></button>)}</div>
  <div id={titleId} className="popup-exposure__agenda" aria-live="polite" aria-atomic="false">
   <h3>{day.label} · 노출 기간 {day.items.length}개</h3>
   <div className="popup-exposure__scale" aria-hidden="true"><span>00:00</span><span>12:00</span><span>24:00</span></div>
   {day.items.length===0?<p>선택한 날짜에 노출 기간이 있는 팝업이 없습니다.</p>:<ol className="popup-exposure__list">{day.items.map(({record,startPercent,endPercent})=><li key={record.id} data-popup-id={record.id}>
    <h4>{record.title}</h4><p className="popup-exposure__period"><time dateTime={record.startsAt!}>{FORMAT.format(new Date(record.startsAt!))}</time> ~ <time dateTime={record.endsAt!}>{FORMAT.format(new Date(record.endsAt!))}</time></p>
    <div className="popup-exposure__track" aria-hidden="true"><span style={{left:startPercent+'%',width:(endPercent-startPercent)+'%'}}/></div>
    <div className="popup-exposure__actions"><button type="button" className="button" aria-label={record.title+' 미리보기'} disabled={disabled} onClick={event=>{if(!disabled)onPreview(record,event.currentTarget);}}>미리보기</button>{page.operations.edit&&onEdit&&<button type="button" className="button" aria-label={record.title+' 편집'} disabled={disabled} onClick={()=>{if(!disabled)onEdit(record);}}>편집</button>}</div>
   </li>)}</ol>}
  </div>
 </section>;
}
