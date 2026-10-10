import {popupUtc} from './popup-time';
/** UTC seconds use four-digit years; KST may roll the last valid year into10000. */
export const scheduleUtc=popupUtc;
export function scheduleLocalToUtc(value:string):string|null {
 if(value==='')return null;
 if(!/^(?:\d{4}|10000)-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)||value.startsWith('0000-'))throw new Error('Invalid schedule date');
 const wall=value.length===16||value.length===17&&value.startsWith('10000-')?value+':00':value;
 const isoWall=wall.replace(/^10000-/,'+010000-'),date=new Date(isoWall+'Z');
 if(!Number.isFinite(date.valueOf())||date.toISOString()!==isoWall+'.000Z')throw new Error('Invalid schedule date');
 return scheduleUtc(new Date(date.valueOf()-9*60*60*1000).toISOString().replace('.000Z','Z'));
}
export function scheduleUtcToLocal(value:string|null):string {
 if(value===null)return '';
 return new Date(new Date(scheduleUtc(value)).valueOf()+9*60*60*1000).toISOString().slice(0,-5).replace(/^\+010000-/,'10000-');
}
