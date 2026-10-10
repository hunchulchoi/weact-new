import 'server-only';
import type {PublicStoriesCategory,PublicStoriesPage,PublicStoriesQuery} from '@/contracts/public-stories';
import {publicContentId,publicContentJson,publicContentValue} from './public-content-value';
const CATEGORIES=['rescue','animal_updates','press','notice','report'] as const;
const PAGE_KEYS=['category','layout','page','perPage','hasMore','items'];
const ITEM_KEYS=['publicId','version','kind','category','title','summary','publishedAt','modifiedAt','publication'];
function invalid():never{throw new Error('Invalid public stories');}
function object(value:unknown,keys:string[]):Record<string,unknown>{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)invalid();
 const row=value as Record<string,unknown>;if(Object.keys(row).length!==keys.length||Object.keys(row).some(key=>!keys.includes(key)))invalid();return row;
}
function category(value:unknown):value is PublicStoriesCategory{return typeof value==='string'&&CATEGORIES.includes(value as PublicStoriesCategory);}
/** Required exact query. The public list has no all tab and no implicit page defaults. */
export function parsePublicStoriesQuery(query:URLSearchParams):PublicStoriesQuery{
 if(!(query instanceof URLSearchParams)||[...query.keys()].length!==2||query.getAll('category').length!==1||query.getAll('page').length!==1)invalid();
 const tab=query.get('category'),raw=query.get('page');if(!category(tab)||raw===null||! /^[1-9][0-9]{0,4}$/.test(raw)||Number(raw)>10000)invalid();return {category:tab,page:Number(raw)};
}
/** Runtime validation before any request also protects callers outside TypeScript. */
export function publicStoriesQuery(value:unknown):PublicStoriesQuery{
 const row=object(value,['category','page']);if(!category(row.category)||!Number.isSafeInteger(row.page)||Number(row.page)<1||Number(row.page)>10000)invalid();return {category:row.category,page:row.page as number};
}
export function publicStoriesValue(value:unknown,expected:PublicStoriesQuery):PublicStoriesPage{
 const query=publicStoriesQuery(expected),row=object(value,PAGE_KEYS);
 if(row.category!==query.category||row.page!==query.page||row.perPage!==24||!['gallery','feed','board'].includes(row.layout as string)||typeof row.hasMore!=='boolean'||!Array.isArray(row.items)||row.items.length>24||(row.hasMore&&row.items.length!==24))invalid();
 const ids=new Set<string>(),items=row.items.map(value=>{
  const item=object(value,ITEM_KEYS);
  if(!publicContentId(item.publicId)||ids.has(item.publicId)||item.category!==query.category||typeof item.summary!=='string'||!item.summary.isWellFormed()||[...item.summary].length>300||new TextEncoder().encode(item.summary).byteLength>1200)invalid();ids.add(item.publicId);
  // Reuse canonical receipt/date/text validation without ever requesting or returning body text.
  const {bodyText:ignored,...result}=publicContentValue({...item,bodyText:''},item.publicId);void ignored;return result;
 });
 return {category:query.category,layout:row.layout as PublicStoriesPage['layout'],page:query.page,perPage:24,hasMore:row.hasMore,items};
}
/** Strict UTF8, decoded duplicate keys and canonical nonnegative integer tokens outside strings. */
export function publicStoriesJson(bytes:Uint8Array):unknown{
 const value=publicContentJson(bytes),source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 for(let index=0;index<source.length;index++){
  if(source[index]==='"'){for(index++;index<source.length;index++){if(source[index]==='\\'){index++;continue;}if(source[index]==='"')break;}continue;}
  if(!/[-0-9]/.test(source[index]))continue;
  const start=index;while(index+1<source.length&&/[0-9eE+.-]/.test(source[index+1]))index++;
  const number=source.slice(start,index+1);if(!/^(?:0|[1-9][0-9]*)$/.test(number)||!Number.isSafeInteger(Number(number)))invalid();
 }
 return value;
}
