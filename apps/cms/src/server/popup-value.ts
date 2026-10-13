import 'server-only';
import type {PopupPage,PopupRecord} from '@/contracts/popups';
import {popupObject,popupFields,popupId,popupUtc,POPUP_FIELD_KEYS} from './popup-input';
export function popupRecordValue(value:unknown):PopupRecord{
 const row=popupObject(value,[...POPUP_FIELD_KEYS,'id','version','updatedAt',...(value&&typeof value==='object'&&Object.hasOwn(value,'bodyHtml')?['bodyHtml']:[])]);
 if(!popupId(row.id)||!Number.isSafeInteger(row.version)||(row.version as number)<1)throw new Error('Invalid popup');
 const fields=popupFields(row);if(POPUP_FIELD_KEYS.some(key=>row[key]!==fields[key as keyof typeof fields]))throw new Error('Invalid popup');
 return {...fields,id:row.id,version:row.version as number,updatedAt:popupUtc(row.updatedAt)};
}
export function popupPageValue(value:unknown,writes:boolean):PopupPage{
 const row=popupObject(value,['items','operations','asOf']),ops=popupObject(row.operations,['view','create','edit','stop']);
 if(!Array.isArray(row.items)||row.items.length>20||ops.view!==true||['create','edit','stop'].some(k=>typeof ops[k]!=='boolean')||ops.stop!==ops.edit)throw new Error('Invalid popup');
 const items=row.items.map(popupRecordValue);if(new Set(items.map(item=>item.id)).size!==items.length)throw new Error('Invalid popup');
 return {items,operations:{view:true,create:writes&&ops.create===true,edit:writes&&ops.edit===true,stop:writes&&ops.stop===true},asOf:popupUtc(row.asOf)};
}
