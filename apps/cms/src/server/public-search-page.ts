import 'server-only';
import {cache} from 'react';
import type {PublicSearchPage,PublicSearchQuery} from '@/contracts/public-search';
import {loadConfig} from './config';
import {PublicSearchSource} from './public-search-source';
import {PublicContentSourceError} from './public-content-source';
import {publicSearchQuery} from './public-search-value';
export type PublicSearchPageResult={kind:'ready';page:PublicSearchPage}|{kind:'not-found'}|{kind:'changed'}|{kind:'unavailable'};
/** Next decoded searchParams cannot reveal raw letter-encoded aliases. Unknown
 * keys and duplicate arrays still fail before server configuration is read.
 */
export function parsePublicSearchPageQuery(value:Record<string,string|string[]|undefined>):PublicSearchQuery{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).some(key=>typeof key!=='string'||!['q','page'].includes(key)))throw new Error('Invalid public search query');
 const page=Object.hasOwn(value,'page')?value.page:'1';
 if(!Object.hasOwn(value,'q')||typeof value.q!=='string'||typeof page!=='string'||!/^[1-9][0-9]{0,3}$/.test(page))throw new Error('Invalid public search query');
 return publicSearchQuery({q:value.q,page:Number(page),mode:'results'});
}
/** One native ranked search per renderer request; no repeated ranking CAS or
 * process cache. Primitive canonical query/page share metadata and body.
 */
export const loadPublicSearchPage=cache(async(q:string,page:number):Promise<PublicSearchPageResult>=>{
 let query:PublicSearchQuery;try{query=publicSearchQuery({q,page,mode:'results'});}catch{return {kind:'not-found'};}
 try{
  const config=loadConfig();
  const result=await new PublicSearchSource(config.sourceOrigin,fetch,config.searchBackend).search(query);
  if(result.query!==query.q||result.mode!=='results'||result.page!==query.page)throw new Error('Invalid search receipt');
  result.items.forEach(item=>{item.titleSegments.forEach(Object.freeze);item.excerptSegments.forEach(Object.freeze);Object.freeze(item.titleSegments);Object.freeze(item.excerptSegments);Object.freeze(item);});Object.freeze(result.items);Object.freeze(result.terms);
  return {kind:'ready',page:Object.freeze(result)};
 }catch(error){if(error instanceof PublicContentSourceError){if(error.status===400||error.status===404)return {kind:'not-found'};if(error.status===409)return {kind:'changed'};}return {kind:'unavailable'};}
});
