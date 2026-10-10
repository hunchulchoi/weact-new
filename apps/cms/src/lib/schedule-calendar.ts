import type {SchedulePage,ScheduleRecord} from '@/contracts/schedules';
import {scheduleUtc,scheduleUtcToLocal} from './schedule-time';
export type ScheduleCalendarDay={date:string;day:number;weekDay:number;items:ScheduleRecord[]};
export type ScheduleCalendarModel={month:string;title:string;days:ScheduleCalendarDay[];undated:ScheduleRecord[]};
function invalid():never{throw new Error('Invalid schedule calendar');}
function monthParts(value:string):{year:number;month:number}{
 if(typeof value!=='string'||! /^(?:[0-9]{4}|10000)-(?:0[1-9]|1[0-2])$/.test(value))invalid();
 const [year,month]=value.split('-').map(Number);if(year<1||year>10000||year===10000&&month!==1)invalid();return {year,month};
}
function monthKey(year:number,month:number):string{return String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0');}
function wallDate(year:number,month:number,day:number):Date{return new Date((year===10000?'+010000':String(year).padStart(4,'0'))+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0')+'T00:00:00.000Z');}
export function scheduleCalendarMonth(utc:string):string{const localDate=scheduleUtcToLocal(scheduleUtc(utc)).split('T')[0];return localDate.slice(0,localDate.lastIndexOf('-'));}
export function scheduleCalendarMoveMonth(value:string,direction:-1|1):string|null{
 const current=monthParts(value);if(direction!==-1&&direction!==1)invalid();
 const index=(current.year-1)*12+current.month-1+direction;if(index<0||index>(10000-1)*12)return null;
 return monthKey(Math.floor(index/12)+1,index%12+1);
}
function text(value:unknown,max:number,bytes:number):value is string{return typeof value==='string'&&value.isWellFormed()&&[...value].length<=max&&new TextEncoder().encode(value).length<=bytes&&!/[\u0000-\u001f\u007f]/.test(value);}
function checkedPage(page:SchedulePage):Array<{record:ScheduleRecord;start:number|null;end:number|null}>{
 if(!page||!Array.isArray(page.items)||page.items.length>100||!page.operations||page.operations.view!==true||['create','edit','stop'].some(key=>typeof page.operations[key as 'create'|'edit'|'stop']!=='boolean')||page.operations.stop&&!page.operations.edit)invalid();scheduleUtc(page.asOf);
 const owners=new Set<string>();return page.items.map(record=>{
  if(!record||typeof record.id!=='string'||! /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(record.id)||owners.has(record.id)||!Number.isSafeInteger(record.version)||record.version<1||!text(record.title,120,480)||!record.title.length||!['draft','enabled','stopped'].includes(record.publication)||record.location!==null&&!text(record.location,160,640))invalid();
  owners.add(record.id);scheduleUtc(record.updatedAt);
  if((record.startsAt===null)!==(record.endsAt===null)||record.publication==='enabled'&&record.startsAt===null)invalid();
  if(record.startsAt===null&&record.endsAt===null)return {record,start:null,end:null};
  const start=Date.parse(scheduleUtc(record.startsAt)),end=Date.parse(scheduleUtc(record.endsAt));if(end<=start)invalid();return {record,start,end};
 });
}
/** Month-local range checks are bounded to 31 * 100 records, never expanded over entire event duration. */
export function scheduleCalendarModel(page:SchedulePage,month:string):ScheduleCalendarModel{
 const {year,month:n}=monthParts(month),records=checkedPage(page),leap=year%4===0&&(year%100!==0||year%400===0),count=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][n-1];
 const days=Array.from({length:count},(_,index)=>{
  const day=index+1,wall=wallDate(year,n,day),start=wall.valueOf()-9*60*60*1000,end=start+24*60*60*1000;
  return {date:month+'-'+String(day).padStart(2,'0'),day,weekDay:wall.getUTCDay(),items:records.filter(record=>record.start!==null&&record.end!==null&&record.start<end&&record.end>start).map(record=>record.record)};
 });
 return {month,title:year+'년 '+n+'월',days,undated:records.filter(record=>record.start===null).map(record=>record.record)};
}
