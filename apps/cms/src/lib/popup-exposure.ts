import type {PopupPage,PopupRecord} from '@/contracts/popups';
import {popupUtc} from '@/lib/popup-time';
const DAY=86400000,KST=9*3600000;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export type PopupExposureDay={date:string;label:string;weekday:string;start:number;end:number;items:Array<{record:PopupRecord;startPercent:number;endPercent:number}>};
export type PopupExposure={days:PopupExposureDay[];excluded:{draft:number;stopped:number}};
/** Received records only; the server's basis determines the KST window. End is exclusive. */
export function popupExposure(page:PopupPage):PopupExposure {
 if(!page||page.operations?.view!==true||['create','edit','stop'].some(key=>typeof page.operations[key as 'create'|'edit'|'stop']!=='boolean')||page.operations.stop&&!page.operations.edit||!Array.isArray(page.items)||page.items.length>20)throw new Error('Invalid popup exposure');
 const basis=Date.parse(popupUtc(page.asOf)),first=Math.floor((basis+KST)/DAY)*DAY-KST;
 const seen=new Set<string>(),excluded={draft:0,stopped:0};
 const enabled:Array<{record:PopupRecord;start:number;end:number}>=[];
 for(const record of page.items){
  if(!record||!UUID.test(record.id)||seen.has(record.id)||!Number.isSafeInteger(record.version)||record.version<1||!['enabled','draft','stopped'].includes(record.publication)||typeof record.title!=='string'||!record.title.isWellFormed()||!record.title.length||Array.from(record.title).length>120||new TextEncoder().encode(record.title).length>480||/[\u0000-\u001f\u007f]/.test(record.title))throw new Error('Invalid popup exposure');
  seen.add(record.id);
  if((record.startsAt===null)!==(record.endsAt===null))throw new Error('Invalid popup exposure');
  const start=record.startsAt===null?null:Date.parse(popupUtc(record.startsAt)),end=record.endsAt===null?null:Date.parse(popupUtc(record.endsAt));
  if(start!==null&&end!==null&&(end<=start||end-start>366*DAY)||record.publication==='enabled'&&start===null)throw new Error('Invalid popup exposure');
  if(record.publication==='draft'||record.publication==='stopped')excluded[record.publication]++;
  else if(start!==null&&end!==null)enabled.push({record,start,end});
 }
 const weekdays=['일','월','화','수','목','금','토'];
 const days=Array.from({length:7},(_,index):PopupExposureDay=>{
  const start=first+index*DAY,end=start+DAY,wall=new Date(start+KST),year=wall.getUTCFullYear(),month=wall.getUTCMonth()+1,day=wall.getUTCDate();
  return {date:year.toString().padStart(4,'0')+'-'+month.toString().padStart(2,'0')+'-'+day.toString().padStart(2,'0'),label:`${year}년 ${month}월 ${day}일`,weekday:weekdays[wall.getUTCDay()]!,start,end,
   items:enabled.filter(item=>item.start<end&&item.end>start).map(item=>({record:item.record,startPercent:(Math.max(start,item.start)-start)/DAY*100,endPercent:(Math.min(end,item.end)-start)/DAY*100}))};
 });
 return {days,excluded};
}
