import 'server-only';
import type {PopupFields,PopupSaveInput} from '@/contracts/popups';
import {isIP} from 'node:net';
import {utcSeconds} from './visibility-input';
import {sanitizePopupHtml,popupHtmlImages} from '../lib/popup-rich-html';
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export function popupId(value:unknown):value is string{return typeof value==='string'&&UUID.test(value);}
export function popupObject(value:unknown,keys:string[]):Record<string,unknown>{if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).length!==keys.length||Object.keys(value).some(key=>!keys.includes(key)))throw new Error('Invalid popup');return value as Record<string,unknown>;}
function text(value:unknown,max:number,bytes:number,message=false):string{
 if(typeof value!=='string'||!value.isWellFormed())throw new Error('Invalid popup');
 const normalized=message?value.replace(/\r\n?/g,'\n'):value.replace(/^ +| +$/g,'');
 if((message?/[\u0000-\u0008\u000b-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(message?normalized:value)||Array.from(normalized).length<1||Array.from(normalized).length>max||new TextEncoder().encode(normalized).length>bytes)throw new Error('Invalid popup');
 return normalized;
}
export function popupUtc(value:unknown):string{const date=utcSeconds(value);if(date.startsWith('0000-'))throw new Error('Invalid popup');return date;}
export function popupUrl(value:unknown):string{
 if(typeof value!=='string'||!value.length||value.length>2000||/[^\x21-\x7e]|\\/.test(value)||/%(?![0-9a-f]{2})|%(?:[01][0-9a-f]|7f|5c)/i.test(value))throw new Error('Invalid popup');
 if(value.startsWith('/')){if(value.startsWith('//'))throw new Error('Invalid popup');new URL(value,'https://weact-new.devfor.link');return value;}
 const authority=/^https:\/\/([^/?#]+)/i.exec(value)?.[1];if(!authority||authority.includes('@'))throw new Error('Invalid popup');
 const host=authority.startsWith('[')?authority.slice(0,authority.indexOf(']')+1):authority.split(':')[0]!;
 if(!isIP(host)&&!(host.startsWith('[')&&host.endsWith(']')&&isIP(host.slice(1,-1))===6)&&!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.?$/i.test(host))throw new Error('Invalid popup');
 const url=new URL(value);if(url.protocol!=='https:'||!url.hostname||url.username||url.password||(url.port!==''&&Number(url.port)<1))throw new Error('Invalid popup');return value;
}
export const POPUP_FIELD_KEYS=['title','message','startsAt','endsAt','buttonLabel','buttonUrl','publication'];
export function popupFields(value:Record<string,unknown>):PopupFields{
 const title=text(value.title,120,480),message=text(value.message,4000,16000,true);
 if(!['draft','enabled','stopped'].includes(value.publication as string))throw new Error('Invalid popup');
 let startsAt:string|null=null,endsAt:string|null=null;
 if(value.startsAt!==null||value.endsAt!==null){startsAt=popupUtc(value.startsAt);endsAt=popupUtc(value.endsAt);const duration=Date.parse(endsAt)-Date.parse(startsAt);if(duration<=0||duration>366*86400000)throw new Error('Invalid popup');}
 if(value.publication==='enabled'&&startsAt===null)throw new Error('Invalid popup');
 let buttonLabel:string|null=null,buttonUrl:string|null=null;if(value.buttonLabel!==null||value.buttonUrl!==null){buttonLabel=text(value.buttonLabel,40,160);buttonUrl=popupUrl(value.buttonUrl);}
 const bodyHtml=value.bodyHtml===undefined?undefined:typeof value.bodyHtml==='string'?sanitizePopupHtml(value.bodyHtml):(()=>{throw new Error('Invalid popup body');})();
 if(bodyHtml)popupHtmlImages(bodyHtml);
 return {title,message,startsAt,endsAt,buttonLabel,buttonUrl,publication:value.publication as PopupFields['publication'],...(bodyHtml?{bodyHtml}:{})};
}
export function popupInputValue(value:unknown):PopupSaveInput{
 const row=popupObject(value,[...POPUP_FIELD_KEYS,'id','version','mutationId',...(value&&typeof value==='object'&&Object.hasOwn(value,'bodyHtml')?['bodyHtml']:[])]);
 if(!popupId(row.mutationId)||(row.id===null?row.version!==null:!popupId(row.id)||!Number.isSafeInteger(row.version)||(row.version as number)<1||(row.version as number)>9007199254740990))throw new Error('Invalid popup');
 return {...popupFields(row),id:row.id as string|null,version:row.version as number|null,mutationId:row.mutationId};
}
/** Retain native integer-vs-float proof and reject duplicate decoded object keys. */
export function popupJson(bytes:Uint8Array):unknown{
 const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes),value:unknown=JSON.parse(source),stack:Set<string>[]=[];
 for(let i=0;i<source.length;i++){
  if(source[i]==='{'){stack.push(new Set());continue;}if(source[i]==='}'){stack.pop();continue;}if(source[i]!=='"')continue;
  const start=i++;for(;i<source.length;i++){if(source[i]==='\\'){i++;continue;}if(source[i]==='"')break;}
  let next=i+1;while(/[ \t\r\n]/.test(source[next]??'!'))next++;if(source[next]!==':')continue;
  const key=JSON.parse(source.slice(start,i+1)) as string,current=stack.at(-1);if(!current||current.has(key))throw new Error('Invalid popup');current.add(key);
  if(key==='version'&&!/^[ \t\r\n]*(?:null|0|[1-9][0-9]*)[ \t\r\n]*(?=[,}])/.test(source.slice(next+1)))throw new Error('Invalid popup');
 }
 return value;
}
