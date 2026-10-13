import {navigationQuery} from '@/lib/navigation-query';
import 'server-only';
import {cache} from 'react';
import type {PublicStoriesCategory,PublicStoriesPage,PublicStoriesQuery} from '@/contracts/public-stories';
import {PostgresLegacyContentCatalog} from '@/infrastructure/postgres-legacy-content-catalog';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {PublicContentSourceError} from './public-content-error';
import {parsePublicStoriesQuery,publicStoriesQuery} from './public-stories-value';
export type PublicStoriesPageResult={kind:'ready';page:PublicStoriesPage}|{kind:'not-found'}|{kind:'changed'}|{kind:'unavailable'};
/** Next has already decoded query strings. Letter-encoded aliases therefore
 * share the same canonical value; duplicate arrays/unknown keys are refused.
 * Defaults belong to this pilot, not to the native list/source contract.
 */
export function parsePublicStoriesPageQuery(value:Record<string,string|string[]|undefined>):PublicStoriesQuery{
 value=navigationQuery(value,["category", "page"]);
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Object.keys(value).some(key=>!['category','page'].includes(key)))throw new Error('Invalid public list query');
 const category=Object.hasOwn(value,'category')?value.category:'rescue',page=Object.hasOwn(value,'page')?value.page:'1';
 if(typeof category!=='string'||typeof page!=='string')throw new Error('Invalid public list query');
 return parsePublicStoriesQuery(new URLSearchParams({category,page}));
}
/** Primitive cache keys share the one validated source call across metadata and
 * body within a renderer request only. No process-wide publication cache.
 */
export const loadPublicStoriesPage=cache(async(category:PublicStoriesCategory,page:number):Promise<PublicStoriesPageResult>=>{
 let query:PublicStoriesQuery;try{query=publicStoriesQuery({category,page});}catch{return {kind:'not-found'};}
 try{
  const result=await new PostgresLegacyContentCatalog(cmsPostgresRuntime().pool).list(query);
  result.items.forEach(item=>Object.freeze(item));Object.freeze(result.items);
  return {kind:'ready',page:Object.freeze(result)};
 }catch(error){
  if(error instanceof PublicContentSourceError){if(error.status===400||error.status===404)return {kind:'not-found'};if(error.status===409)return {kind:'changed'};}
  return {kind:'unavailable'};
 }
});
