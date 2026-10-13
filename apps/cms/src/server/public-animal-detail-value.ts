import 'server-only';
import type {PublicAnimalDetail,PublicAnimalRelatedContent} from '@/contracts/public-animal-detail';
import {publicAnimalsJson,publicAnimalsValue} from './public-animals-value';
import {publicContentId} from './public-content-value';
function invalid():never{throw new Error('Invalid public animal detail');}
function exact(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)invalid();const row=value as Record<string,unknown>;if(Object.keys(row).length!==keys.length||Object.keys(row).some(key=>!keys.includes(key)))invalid();return row;
}
function text(value:unknown,bytes:number,multiline=false):string{
 if(typeof value!=='string'||!value.isWellFormed()||new TextEncoder().encode(value).length>bytes||(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(value))invalid();return value;
}
function nullable(value:unknown,bytes:number,multiline=false):string|null{return value===null?null:text(value,bytes,multiline);}
function reference(value:unknown):void{
 const row=exact(value,['url','observed_at']),raw=text(row.url,65535);
 // Native Contents::sourceReference has exact lowercase scheme/host, no credentials/port/fragment.
 if(!/^https:\/\/weactkorea\.org(?=[/?]|$)/.test(raw)||/[#\\\u0000-\u0020\u007f]/.test(raw))invalid();let url:URL;try{url=new URL(raw);}catch{invalid();}
 if(url.protocol!=='https:'||url.hostname!=='weactkorea.org'||url.username||url.password||url.port||url.hash)invalid();
 // Native accepts any string or null here, rather than guaranteeing a parsed datetime.
 // This bounded opaque field is compared and discarded, never rendered as a fact/date.
 nullable(row.observed_at,65535,true);
}
function published(value:unknown):string|null{
 if(value===null)return null;const raw=text(value,26);if(!/^(?!0000)[0-9]{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.[0-9]{1,6})?$/.test(raw))invalid();const stamp=raw.slice(0,19).replace(' ','T')+'Z';if(!Number.isFinite(Date.parse(stamp))||new Date(stamp).toISOString().replace('.000Z','Z')!==stamp||Date.parse(stamp)>Date.now())invalid();return raw;
}
function related(value:unknown):PublicAnimalRelatedContent[]{
 if(!Array.isArray(value)||value.length>6)invalid();const ids=new Set<string>();return value.map(item=>{
  if(!item||typeof item!=='object'||Array.isArray(item))invalid();const row=exact(item,['public_id','kind','title','summary','body_text','published_at','relation',...(Object.hasOwn(item,'source_reference')?['source_reference']:[])]);
  if(!publicContentId(row.public_id)||ids.has(row.public_id)||row.kind!=='story'||!['rescue','update','adoption_review'].includes(row.relation as string))invalid();ids.add(row.public_id);
  if(Object.hasOwn(row,'source_reference'))reference(row.source_reference);text(row.body_text,1024*1024,true);
  return {publicId:row.public_id,title:text(row.title,1200),summary:text(row.summary,65535,true),publishedAt:published(row.published_at),relation:row.relation as PublicAnimalRelatedContent['relation'],url:'/?content='+row.public_id};
 });
}
export function publicAnimalDetailValue(value:unknown,expectedId:string):PublicAnimalDetail{
 if(!publicContentId(expectedId)||!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)invalid();const row=value as Record<string,unknown>;
 if(row.public_id!==expectedId||!Object.hasOwn(row,'related_contents'))invalid();
 const {related_contents,source_reference,...base}=row;if(Object.hasOwn(row,'source_reference'))reference(source_reference);
 const tab=base.is_hall_of_fame?'honorary':base.adoption_status==='adopted'?'adopted':base.application_status==='open'?'available':'preparing';
 // A one-row validation wrapper, not a fabricated source/corpus. Frozen CP143
 // checks the exact original public fields and discarded media/application URLs.
 const animal=publicAnimalsValue({items:[base],total:1,offset:0,has_more:false},{tab,page:1,q:'',species:null,sex:null,minAge:null,maxAge:null,minWeight:null,maxWeight:null}).items[0];
 return {...animal,...(row.can_apply?{adoptionApplicationUrl:row.adoption_application_url as string}:{}),...(row.can_foster?{fosterApplicationUrl:row.foster_application_url as string}:{}),healthText:nullable(row.health_text,65535,true),personalityText:nullable(row.personality_text,65535,true),careNotes:nullable(row.care_notes,65535,true),rescueBackground:nullable(row.rescue_background,65535,true),rescueDate:row.rescue_date as string|null,rescueLocation:nullable(row.rescue_location,1020),rescueProject:nullable(row.rescue_project,764),relatedContents:related(related_contents)};
}
/** Same strict UTF8/decoded duplicate keys/canonical numeric fields as the original list. */
export const publicAnimalDetailJson=publicAnimalsJson;
