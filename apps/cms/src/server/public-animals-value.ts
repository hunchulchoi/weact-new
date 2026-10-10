import 'server-only';
import type {PublicAnimal,PublicAnimalTab,PublicAnimalsPage,PublicAnimalsQuery} from '@/contracts/public-animals';
import {publicContentId,publicContentJson} from './public-content-value';
const TABS=['available','preparing','adopted','honorary'] as const;
const QUERY=['tab','page','q','species','sex','minAge','maxAge','minWeight','maxWeight'];
const RAW_QUERY=['tab','page','q','species','sex','min_age','max_age','min_weight','max_weight'];
// Policy::projection (22 fields), Repository::publicAnimal(false) and its conditional application URLs.
const ITEM=['public_id','slug','name','species_code','sex','neuter_status','breed_label','size_label','birth_date','birth_precision','weight_kg','health_text','personality_text','care_notes','rescue_background','rescue_date','rescue_location','rescue_project','is_hall_of_fame','adoption_status','application_status','adoption_changed_at','can_apply','can_foster','age_months','videos','gallery'];
const speciesPattern=/^[a-z][a-z0-9_-]{0,31}$/;
function invalid():never{throw new Error('Invalid public animals');}
function exact(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)invalid();
 const row=value as Record<string,unknown>;if(Object.keys(row).length!==keys.length||Object.keys(row).some(key=>!keys.includes(key)))invalid();return row;
}
function text(value:unknown,bytes:number,scalars?:number,multiline=false):string{
 if(typeof value!=='string'||!value.isWellFormed()||new TextEncoder().encode(value).length>bytes||(scalars!==undefined&&[...value].length>scalars)||(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value))invalid();return value;
}
function nullableText(value:unknown,bytes:number,scalars?:number,multiline=false):string|null{return value===null?null:text(value,bytes,scalars,multiline);}
function integer(value:unknown,min=0,max=Number.MAX_SAFE_INTEGER):number{if(typeof value!=='number'||!Number.isSafeInteger(value)||Object.is(value,-0)||value<min||value>max)invalid();return value;}
function decimal(value:unknown,max=999.999):number{if(typeof value!=='number'||!Number.isFinite(value)||Object.is(value,-0)||value<0||value>max||! /^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,3})?$/.test(String(value)))invalid();return value;}
function oneOf<T extends string>(value:unknown,values:readonly T[]):T{if(typeof value!=='string'||!values.includes(value as T))invalid();return value as T;}
function date(value:unknown):string|null{
 if(value===null)return null;const raw=text(value,10);if(!/^(?!0000)[0-9]{4}-\d{2}-\d{2}$/.test(raw)||!Number.isFinite(Date.parse(raw+'T00:00:00Z'))||new Date(raw+'T00:00:00Z').toISOString().slice(0,10)!==raw)invalid();return raw;
}
const asciiTrim=(value:string)=>value.replace(/^[ \t\n\r\v\0]+|[ \t\n\r\v\0]+$/g,'');
export function publicAnimalsQuery(value:unknown):PublicAnimalsQuery{
 const row=exact(value,QUERY),tab=oneOf(row.tab,TABS),page=integer(row.page,1,41667);
 // Native trim() is applied before validation. Only boundary ASCII whitespace is removed.
 const q=typeof row.q==='string'?text(asciiTrim(row.q),480,120):invalid();
 const species=row.species===null?null:typeof row.species==='string'?asciiTrim(row.species):invalid();if(species!==null&&(species===''||!speciesPattern.test(species)))invalid();
 const sex=row.sex===null?null:oneOf(typeof row.sex==='string'?asciiTrim(row.sex):row.sex,['male','female','unknown']);
 const minAge=row.minAge===null?null:integer(row.minAge,0,65535),maxAge=row.maxAge===null?null:integer(row.maxAge,0,65535);
 const minWeight=row.minWeight===null?null:decimal(row.minWeight),maxWeight=row.maxWeight===null?null:decimal(row.maxWeight);
 if((minAge!==null&&maxAge!==null&&minAge>maxAge)||(minWeight!==null&&maxWeight!==null&&minWeight>maxWeight))invalid();
 return {tab,page,q,species,sex,minAge,maxAge,minWeight,maxWeight};
}
/** Decoded query contract; duplicate/unknown keys and noncanonical numeric strings are refused. */
export function parsePublicAnimalsQuery(value:URLSearchParams):PublicAnimalsQuery{
 if(!(value instanceof URLSearchParams)||[...value.keys()].some(key=>!RAW_QUERY.includes(key)||value.getAll(key).length!==1)||value.getAll('tab').length!==1||value.getAll('page').length!==1)invalid();
 const number=(key:string,weight=false):number|null=>{const raw=value.get(key);if(raw===null)return null;if(!(weight?/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,3})?$/:/^(?:0|[1-9][0-9]*)$/).test(raw))invalid();return Number(raw);};
 return publicAnimalsQuery({tab:value.get('tab'),page:number('page'),q:value.get('q')??'',species:value.get('species'),sex:value.get('sex'),minAge:number('min_age'),maxAge:number('max_age'),minWeight:number('min_weight',true),maxWeight:number('max_weight',true)});
}
function discardUrl(value:unknown):void{
 const raw=text(value,65535);let url:URL;try{url=new URL(raw);}catch{invalid();}if(url.protocol!=='https:'||url.username||url.password)invalid();
}
function gallery(value:unknown):void{
 // Current Media::setGallery accepts <=40. PublicGallery itself has no SQL LIMIT;
 // this is a bounded reader contract, not a claim about every legacy association.
 if(!Array.isArray(value)||value.length>40)invalid();
 for(const item of value){const row=exact(item,['url','width','height','alt','srcset','detail_url','detail_width','detail_height','detail_srcset']);
  text(row.url,8192);text(row.detail_url,8192);text(row.srcset,32768);text(row.detail_srcset,32768);text(row.alt,2000,500,true);
  for(const key of['width','height','detail_width','detail_height'])integer(row[key],1,16384);
 }
}
function videos(value:unknown):void{
 if(!Array.isArray(value)||value.length>3)invalid();for(const item of value){const row=exact(item,['url','label','provider','embed_url']);text(row.url,2048);text(row.embed_url,2048);text(row.label,1020,255);oneOf(row.provider,['YouTube','Vimeo']);}
}
function animal(value:unknown,tab:PublicAnimalTab):PublicAnimal{
 // Conditional URL keys cannot be injected into an otherwise view-only projection.
 if(!value||typeof value!=='object'||Array.isArray(value))invalid();const prelim=value as Record<string,unknown>;
 if(typeof prelim.can_apply!=='boolean'||typeof prelim.can_foster!=='boolean')invalid();
 const row=exact(value,[...ITEM,...(prelim.can_apply?['adoption_application_url']:[]),...(prelim.can_foster?['foster_application_url']:[])]);
 if(!publicContentId(row.public_id)||typeof row.slug!=='string'||!/^[a-z0-9][a-z0-9-]{0,190}$/.test(row.slug))invalid();
 const name=text(row.name,480,120);if(name==='')invalid();const species=text(row.species_code,32);if(!speciesPattern.test(species))invalid();
 const sex=oneOf(row.sex,['male','female','unknown']),neuterStatus=oneOf(row.neuter_status,['neutered','intact','scheduled','unknown']),birthPrecision=oneOf(row.birth_precision,['exact','month','year','estimated','unknown']);
 const birthDate=date(row.birth_date);if((birthDate===null)!==(birthPrecision==='unknown')||(birthDate!==null&&((birthPrecision==='month'&&!birthDate.endsWith('-01'))||(birthPrecision==='year'&&!birthDate.endsWith('-01-01')))))invalid();
 const weightKg=row.weight_kg===null?null:decimal(row.weight_kg);if(weightKg===0)invalid();const ageMonths=row.age_months===null?null:integer(row.age_months);
 const adoptionStatus=oneOf(row.adoption_status,['available','adopted']),applicationStatus=oneOf(row.application_status,['open','under_review','closed']);if(typeof row.is_hall_of_fame!=='boolean')invalid();
 const actual=row.is_hall_of_fame?'honorary':adoptionStatus==='adopted'?'adopted':applicationStatus==='open'?'available':'preparing';if(actual!==tab)invalid();
 // Visibility authority belongs to the original Policy/publicProjection. These
 // extra public fields are validated and compared but never emitted as UI grants.
 if((row.can_apply||row.can_foster)&&(adoptionStatus!=='available'||applicationStatus!=='open'))invalid();
 if(row.can_apply)discardUrl(row.adoption_application_url);if(row.can_foster)discardUrl(row.foster_application_url);
 for(const key of['health_text','personality_text','care_notes','rescue_background'])nullableText(row[key],65535,undefined,true);
 date(row.rescue_date);nullableText(row.rescue_location,1020,255);nullableText(row.rescue_project,764,191);
 const changed=text(row.adoption_changed_at,26);if(!/^(?!0000)[0-9]{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.[0-9]{1,6})?$/.test(changed))invalid();const stamp=changed.slice(0,19).replace(' ','T')+'Z';if(!Number.isFinite(Date.parse(stamp))||new Date(stamp).toISOString().replace('.000Z','Z')!==stamp)invalid();
 gallery(row.gallery);videos(row.videos);
 return {publicId:row.public_id,name,species,sex,neuterStatus,breedLabel:nullableText(row.breed_label,256,64),sizeLabel:nullableText(row.size_label,256,64),birthDate,birthPrecision,ageMonths,weightKg,adoptionStatus,applicationStatus,isHallOfFame:row.is_hall_of_fame,url:'/?animal='+row.public_id};
}
export function publicAnimalsValue(value:unknown,expected:PublicAnimalsQuery):PublicAnimalsPage{
 const query=publicAnimalsQuery(expected),row=exact(value,['items','total','offset','has_more']),total=integer(row.total),offset=integer(row.offset),expectedOffset=(query.page-1)*24;
 if(offset!==expectedOffset||typeof row.has_more!=='boolean'||!Array.isArray(row.items)||row.items.length>24||row.items.length!==Math.min(24,Math.max(0,total-offset))||row.has_more!==(offset+row.items.length<total))invalid();
 const seen=new Set<string>(),items=row.items.map(value=>{const item=animal(value,query.tab);if(seen.has(item.publicId))invalid();seen.add(item.publicId);if(query.species!==null&&item.species!==query.species||query.sex!==null&&item.sex!==query.sex)invalid();if(query.minAge!==null&&(item.ageMonths===null||item.ageMonths<query.minAge)||query.maxAge!==null&&(item.ageMonths===null||item.ageMonths>query.maxAge)||query.minWeight!==null&&(item.weightKg===null||item.weightKg<query.minWeight)||query.maxWeight!==null&&(item.weightKg===null||item.weightKg>query.maxWeight))invalid();return item;});
 return {tab:query.tab,page:query.page,perPage:24,total,hasMore:row.has_more,items};
}
/** All numeric wire fields are canonical nonnegative integers except stored decimal kg. */
export function publicAnimalsJson(bytes:Uint8Array):unknown{
 const value=publicContentJson(bytes),raw=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);let key='';
 for(let index=0;index<raw.length;index++){
  if(raw[index]==='"'){const start=index;for(index++;index<raw.length;index++){if(raw[index]==='\\'){index++;continue;}if(raw[index]==='"')break;}let next=index+1;while(/[ \t\r\n]/.test(raw[next]??'!'))next++;if(raw[next]===':')key=JSON.parse(raw.slice(start,index+1)) as string;continue;}
  if(!/[-0-9]/.test(raw[index]))continue;const start=index;while(index+1<raw.length&&/[0-9eE+.-]/.test(raw[index+1]))index++;const token=raw.slice(start,index+1);
  if(key==='weight_kg'){if(!/^(?:0|[1-9][0-9]*)(?:\.[0-9]{1,3})?$/.test(token)||!Number.isFinite(Number(token)))invalid();}
  else if(!/^(?:0|[1-9][0-9]*)$/.test(token)||!Number.isSafeInteger(Number(token)))invalid();
 }
 return value;
}
