import 'server-only';
import type {ScheduleFields,ScheduleSaveInput} from '@/contracts/schedules';
// Identity, raw JSON and link syntax are identical across independent management menus.
import {popupId,popupObject,popupUtc,popupUrl,popupJson} from './popup-input';
export const scheduleId=popupId,scheduleObject=popupObject,scheduleUtc=popupUtc,scheduleUrl=popupUrl,scheduleJson=popupJson;
export const SCHEDULE_FIELD_KEYS=['title','description','startsAt','endsAt','location','detailsUrl','publication'];
function text(value:unknown,max:number,bytes:number,multiline=false):string{
 if(typeof value!=='string'||!value.isWellFormed())throw new Error('Invalid schedule');
 const normalized=multiline?value.replace(/\r\n?/g,'\n'):value.replace(/^ +| +$/g,'');
 if((multiline?/[\u0000-\u0008\u000b-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(multiline?normalized:value)||Array.from(normalized).length<1||Array.from(normalized).length>max||new TextEncoder().encode(normalized).length>bytes)throw new Error('Invalid schedule');
 return normalized;
}
export function scheduleFields(row:Record<string,unknown>):ScheduleFields{
 const title=text(row.title,120,480),description=text(row.description,4000,16000,true);
 if(!['draft','enabled','stopped'].includes(row.publication as string))throw new Error('Invalid schedule');
 let startsAt:string|null=null,endsAt:string|null=null;
 if(row.startsAt!==null||row.endsAt!==null){startsAt=scheduleUtc(row.startsAt);endsAt=scheduleUtc(row.endsAt);if(Date.parse(endsAt)<=Date.parse(startsAt))throw new Error('Invalid schedule');}
 if(row.publication==='enabled'&&startsAt===null)throw new Error('Invalid schedule');
 const location=row.location===null?null:text(row.location,160,640),detailsUrl=row.detailsUrl===null?null:scheduleUrl(row.detailsUrl);
 return {title,description,startsAt,endsAt,location,detailsUrl,publication:row.publication as ScheduleFields['publication']};
}
export function scheduleInputValue(value:unknown):ScheduleSaveInput{
 const row=scheduleObject(value,[...SCHEDULE_FIELD_KEYS,'id','version','mutationId']);
 if(!scheduleId(row.mutationId)||(row.id===null?row.version!==null:!scheduleId(row.id)||!Number.isSafeInteger(row.version)||(row.version as number)<1||(row.version as number)>9007199254740990))throw new Error('Invalid schedule');
 return {...scheduleFields(row),id:row.id as string|null,version:row.version as number|null,mutationId:row.mutationId};
}
