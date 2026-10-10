import 'server-only';
import type {PublicSearchPage,PublicSearchQuery,PublicSearchSegment} from '@/contracts/public-search';
import {publicPageJson} from './public-page-value';
const NATIVE_KEYS=['query','items','page','has_more','terms'];
const ITEM_KEYS=['title','excerpt','label','url','title_html','excerpt_html'];
const LABELS=['위액트 안내','구조 소식','구조 동물 소식','언론 보도','공지사항','활동 보고','활동 소식'];
const ORIGINS=['https://weact-new.devfor.link','http://127.0.0.1:18080','http://localhost:18080','http://weact-new-nginx-1'];
const encoder=new TextEncoder();
function invalid():never{throw new Error('Invalid public search');}
function object(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)invalid();
 const row=value as Record<string,unknown>;if(Object.keys(row).length!==keys.length||Object.keys(row).some(key=>!keys.includes(key)))invalid();return row;
}
function text(value:unknown,maxBytes:number):string{
 if(typeof value!=='string'||!value.isWellFormed()||encoder.encode(value).byteLength>maxBytes||/[\u0000-\u001f\u007f]/.test(value))invalid();return value;
}
/** PCRE Unicode \s used by SearchText::query differs from JavaScript \s/trim.
 * Raw controls and bytes are checked before collapse; FEFF/200B stay literal.
 */
export function normalizePublicSearchQuery(value:unknown):string{
 const raw=text(value,480),normalized=raw.replace(/[ \u0085\u00a0\u1680\u180e\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/g,' ').replace(/^ +| +$/g,'');
 if(!normalized||[...normalized].length>120)invalid();return normalized;
}
export function publicSearchQuery(value:unknown):PublicSearchQuery{
 const row=object(value,['q','page','mode']);if(!Number.isSafeInteger(row.page)||Number(row.page)<1||Number(row.page)>1000||!['suggest','results'].includes(row.mode as string))invalid();
 return{q:normalizePublicSearchQuery(row.q),page:row.page as number,mode:row.mode as PublicSearchQuery['mode']};
}
export function parsePublicSearchQuery(value:URLSearchParams):PublicSearchQuery{
 if(!(value instanceof URLSearchParams)||[...value.keys()].length!==3||['q','page','mode'].some(key=>value.getAll(key).length!==1))invalid();
 const page=value.get('page');if(page===null||!/^[1-9][0-9]{0,3}$/.test(page))invalid();return publicSearchQuery({q:value.get('q'),page:Number(page),mode:value.get('mode')});
}
/** Exact Cms::link routes only. Native host text is never a destination authority. */
export function publicSearchUrl(value:unknown):string{
 const raw=text(value,2048);let local=raw;
 if(!raw.startsWith('/?')){const origin=ORIGINS.find(origin=>raw.startsWith(origin+'/?'));if(!origin)invalid();local=raw.slice(origin.length);}
 if(!/^\/\?(?:content=[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}|view=(?:about|volunteer|donate|stories))$/.test(local))invalid();return local;
}
const entities:Record<string,string>={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#039;':"'"};
function escape(value:string):string{return value.replace(/[&<>"']/g,char=>char==='&'?'&amp;':char==='<'?'&lt;':char==='>'?'&gt;':char==='"'?'&quot;':'&#039;');}
/** Only exact native <mark> wrappers and htmlspecialchars text; decode once.
 * No DOM parser, HTML node, URL, attribute or entity-generated mark is returned.
 */
export function publicSearchHighlights(html:unknown,plain:string):PublicSearchSegment[]{
 const raw=text(html,32768),segments:PublicSearchSegment[]=[];let cursor=0,marked=false,markText='';
 while(cursor<raw.length){
  if(raw.startsWith('<mark>',cursor)){if(marked)invalid();marked=true;markText='';cursor+=6;continue;}
  if(raw.startsWith('</mark>',cursor)){if(!marked||!markText)invalid();marked=false;cursor+=7;continue;}
  let next=raw.indexOf('<',cursor);if(next<0)next=raw.length;if(next===cursor)invalid();
  const token=raw.slice(cursor,next),decoded=token.replace(/&(?:amp|lt|gt|quot|#039);/g,entity=>entities[entity]);if(escape(decoded)!==token)invalid();
  if(decoded){if(marked)markText+=decoded;const last=segments.at(-1);if(last&&last.highlight===marked)last.text+=decoded;else segments.push({text:decoded,highlight:marked});}
  cursor=next;
 }
 if(marked||segments.map(segment=>segment.text).join('')!==plain)invalid();return segments;
}
export function publicSearchValue(value:unknown,input:PublicSearchQuery):PublicSearchPage{
 const query=publicSearchQuery(input),row=object(value,NATIVE_KEYS),limit=query.mode==='suggest'?6:24;
 if(row.query!==query.q||row.page!==query.page||typeof row.has_more!=='boolean'||!Array.isArray(row.items)||row.items.length>limit||!Array.isArray(row.terms)||row.terms.length>32)invalid();
 const unique=new Set<string>(),terms=row.terms.map(value=>{const term=text(value,320);if([...term].length<2||/ /.test(term)||unique.has(term))invalid();unique.add(term);return term;});
 if(!terms.length&&(row.items.length||row.has_more))invalid();
 const items=row.items.map(value=>{
  const item=object(value,ITEM_KEYS),title=text(item.title,1200),excerpt=text(item.excerpt,728),label=text(item.label,120),url=publicSearchUrl(item.url);
  if([...excerpt].length>182||!LABELS.includes(label))invalid();
  return{title,excerpt,label,url,titleSegments:publicSearchHighlights(item.title_html,title),excerptSegments:publicSearchHighlights(item.excerpt_html,excerpt)};
 });
 return{query:query.q,mode:query.mode,page:query.page,hasMore:row.has_more,terms,items};
}
export function publicSearchJson(bytes:Uint8Array):unknown{if(bytes.byteLength>512*1024)invalid();return publicPageJson(bytes);}
