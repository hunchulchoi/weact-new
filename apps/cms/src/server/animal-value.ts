import 'server-only';
import {animalStateAuthority} from '@/lib/animal-state-result';
import {ANIMAL_STATES,ANIMAL_PUBLIC_TABS,ANIMAL_NOTE_KEYS,type DomainAnimalFilters,type DomainAnimalSummary,type DomainAnimalPage,type DomainAnimalDetail} from '@/contracts/domain-animals';
import type {DomainAnimalHistory,DomainAnimalStateChange,AnimalStateAxis} from '@/contracts/domain-animal-history';
const SUMMARY=['id','version','name','species','protection','adoption','application','publication','isPublic','publicTab','updatedAt','canEdit'];
export function animalRecord(value:unknown,keys:readonly string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid animal data');
 const obj=value as Record<string,unknown>;
 if(Object.keys(obj).length!==keys.length||keys.some(k=>!Object.hasOwn(obj,k)))throw new Error('Invalid animal data');
 return obj;
}
export function animalId(value:unknown):value is string{return typeof value==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(value);}
export function animalText(value:unknown,maxChars:number,maxBytes:number,multiline=false):value is string{
 return typeof value==='string'&&value.isWellFormed()&&Array.from(value).length<=maxChars&&Buffer.byteLength(value,'utf8')<=maxBytes&&!(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value);
}
function timestamp(value:unknown):value is string{
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{6})?Z$/.test(value))return false;
 const base=value.slice(0,19), date=new Date(base+'.000Z');
 return Number.isFinite(date.valueOf())&&date.toISOString()===base+'.000Z';
}
function member(value:unknown,allowed:readonly string[]):value is string{return typeof value==='string'&&allowed.includes(value);}
export function animalFilters(value:unknown):DomainAnimalFilters{
 const v=animalRecord(value,['q','offset','protection','adoption','application','publication','publicTab']);
 if(!animalText(v.q,120,480)||!Number.isSafeInteger(v.offset)||(v.offset as number)<0||(v.offset as number)>1000000)throw new Error('Invalid animal filters');
 for(const k of ['protection','adoption','application','publication'] as const)if(v[k]!==''&&!member(v[k],ANIMAL_STATES[k]))throw new Error('Invalid animal filters');
 if(v.publicTab!==''&&!member(v.publicTab,ANIMAL_PUBLIC_TABS))throw new Error('Invalid animal filters');
 return {...v} as DomainAnimalFilters;
}
export function animalSummaryValue(value:unknown):DomainAnimalSummary{
 const v=animalRecord(value,SUMMARY);
 if(!animalId(v.id)||!Number.isSafeInteger(v.version)||(v.version as number)<1||!animalText(v.name,120,480,true)||!(/[^ \t\r\n]/.test(v.name as string))||typeof v.species!=='string'||!/^[a-z][a-z0-9_-]{0,31}$/.test(v.species)||!timestamp(v.updatedAt)||v.canEdit!==false)throw new Error('Invalid animal data');
 for(const k of ['protection','adoption','application','publication'] as const)if(!member(v[k],ANIMAL_STATES[k]))throw new Error('Invalid animal data');
 const publicState=v.publication==='published'&&v.protection==='in_care';
 if(v.isPublic!==publicState||(!publicState?v.publicTab!==null:!member(v.publicTab,ANIMAL_PUBLIC_TABS)))throw new Error('Invalid animal data');
 if(publicState&&v.publicTab!=='honorary'){
  const tab=v.adoption==='adopted'?'adopted':v.application==='open'?'available':'preparing';
  if(v.publicTab!==tab)throw new Error('Invalid animal data');
 }
 return {...v} as DomainAnimalSummary;
}
export function animalPageValue(value:unknown,offset:number):DomainAnimalPage{
 const v=animalRecord(value,['items','total','offset','limit','hasMore']);
 if(!Array.isArray(v.items)||!Number.isSafeInteger(v.total)||(v.total as number)<0||v.offset!==offset||v.limit!==24||v.items.length!==Math.min(24,Math.max(0,(v.total as number)-offset))||v.hasMore!==(offset+24<(v.total as number)))throw new Error('Invalid animal page');
 const items=v.items.map(animalSummaryValue);
 if(new Set(items.map(i=>i.id)).size!==items.length)throw new Error('Invalid animal page');
 return {items,total:v.total as number,offset,limit:24,hasMore:v.hasMore as boolean};
}
export function animalDetailValue(value:unknown,id:string):DomainAnimalDetail{
 const extra=value&&typeof value==='object'&&Object.hasOwn(value,'canChangeState');
 const v=animalRecord(value,[...SUMMARY,'sex','notes',...(extra?['canChangeState']:[])]);
 const stateAuthority=extra?animalStateAuthority(v.canChangeState):undefined;
 if(typeof v.canEdit!=='boolean')throw new Error('Invalid animal detail');
 const summary=animalSummaryValue(Object.fromEntries(SUMMARY.map(k=>[k,k==='canEdit'?false:v[k]])));
 if(summary.id!==id||!member(v.sex,['male','female','unknown']))throw new Error('Invalid animal detail');
 const notes=animalRecord(v.notes,ANIMAL_NOTE_KEYS);
 for(const k of ANIMAL_NOTE_KEYS)if(notes[k]!==null&&!animalText(notes[k],65535,65535,true))throw new Error('Invalid animal notes');
 return {...summary,canEdit:v.canEdit,sex:v.sex as DomainAnimalDetail['sex'],notes:{...notes} as DomainAnimalDetail['notes'],...(stateAuthority?{canChangeState:stateAuthority}:{})};
}

/** A caller supplied version is an integer, never a WordPress post identity/hash. */
export function animalVersion(value:unknown):value is number{return Number.isSafeInteger(value)&&(value as number)>0;}
export function animalHistoryValue(value:unknown,id:string,version:number):DomainAnimalHistory{
 const v=animalRecord(value,['id','version','items']);
 if(!animalId(v.id)||v.id!==id||!animalVersion(v.version)||v.version!==version||!Array.isArray(v.items)||v.items.length>50)throw new Error('Invalid animal history');
 let previous:string|undefined;
 const items:DomainAnimalStateChange[]=v.items.map(raw=>{
  const event=animalRecord(raw,['axis','from','to','reason','occurredAt']);
  if(typeof event.axis!=='string'||!Object.hasOwn(ANIMAL_STATES,event.axis))throw new Error('Invalid animal history');
  const axis=event.axis as AnimalStateAxis;
  if(!member(event.from,ANIMAL_STATES[axis])||!member(event.to,ANIMAL_STATES[axis])||event.from===event.to||!animalText(event.reason,500,2000,true)||!/[^ \t\r\n]/.test(event.reason)||!timestamp(event.occurredAt)||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(event.occurredAt)||previous!==undefined&&event.occurredAt>previous)throw new Error('Invalid animal history');
  previous=event.occurredAt;
  return {axis,from:event.from,to:event.to,reason:event.reason,occurredAt:event.occurredAt};
 });
 return {id,version,items};
}
