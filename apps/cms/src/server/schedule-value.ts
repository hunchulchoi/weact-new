import 'server-only';
import type {SchedulePage,ScheduleRecord} from '@/contracts/schedules';
import {scheduleObject,scheduleFields,scheduleId,scheduleUtc,SCHEDULE_FIELD_KEYS} from './schedule-input';
export function scheduleRecordValue(value:unknown):ScheduleRecord{
 const row=scheduleObject(value,[...SCHEDULE_FIELD_KEYS,'id','version','updatedAt']);
 if(!scheduleId(row.id)||!Number.isSafeInteger(row.version)||(row.version as number)<1)throw new Error('Invalid schedule');
 const fields=scheduleFields(row);if(SCHEDULE_FIELD_KEYS.some(key=>row[key]!==fields[key as keyof typeof fields]))throw new Error('Invalid schedule');
 return {...fields,id:row.id,version:row.version as number,updatedAt:scheduleUtc(row.updatedAt)};
}
export function schedulePageValue(value:unknown,writes:boolean):SchedulePage{
 const row=scheduleObject(value,['items','operations','asOf']),ops=scheduleObject(row.operations,['view','create','edit','stop']);
 if(!Array.isArray(row.items)||row.items.length>100||ops.view!==true||['create','edit','stop'].some(k=>typeof ops[k]!=='boolean')||ops.stop!==ops.edit)throw new Error('Invalid schedule');
 const items=row.items.map(scheduleRecordValue);if(new Set(items.map(item=>item.id)).size!==items.length)throw new Error('Invalid schedule');
 return {items,operations:{view:true,create:writes&&ops.create===true,edit:writes&&ops.edit===true,stop:writes&&ops.stop===true},asOf:scheduleUtc(row.asOf)};
}
