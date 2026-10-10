/** Popup scheduling always uses UTC+09:00, never the browser's local timezone. */
export function popupUtc(value:unknown):string {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(value)||value.startsWith('0000-'))throw new Error('Invalid popup date');
 const parsed=new Date(value);if(!Number.isFinite(parsed.valueOf())||parsed.toISOString()!==value.replace('Z','.000Z'))throw new Error('Invalid popup date');return value;
}
export function popupLocalToUtc(value:string):string|null {
 if(value==='')return null;
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)||value.startsWith('0000-'))throw new Error('Invalid popup date');
 const wall=value.length===16?value+':00':value,date=new Date(wall+'Z');
 if(!Number.isFinite(date.valueOf())||date.toISOString()!==wall+'.000Z')throw new Error('Invalid popup date');
 return popupUtc(new Date(date.valueOf()-9*60*60*1000).toISOString().replace('.000Z','Z'));
}
export function popupUtcToLocal(value:string|null):string {
 if(value===null)return '';
 const local=new Date(new Date(popupUtc(value)).valueOf()+9*60*60*1000).toISOString().slice(0,-5);
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(local))throw new Error('Invalid popup date');return local;
}
