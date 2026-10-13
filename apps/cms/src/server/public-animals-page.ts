import {navigationQuery} from '@/lib/navigation-query';
import 'server-only';
import {cache} from 'react';
import type {PublicAnimalsPage,PublicAnimalsQuery} from '@/contracts/public-animals';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {PostgresLegacyPublicReadRepository} from '@/infrastructure/postgres-legacy-public-read-repository';
import {PublicContentSourceError} from './public-content-error';
import {parsePublicAnimalsQuery,publicAnimalsQuery} from './public-animals-value';
export type PublicAnimalsPageResult={kind:'ready';page:PublicAnimalsPage}|{kind:'not-found'}|{kind:'changed'}|{kind:'unavailable'};
export function parsePublicAnimalsPageQuery(value:Record<string,string|string[]|undefined>):PublicAnimalsQuery{
 value=navigationQuery(value,["tab", "page", "q", "species", "sex", "min_age", "max_age", "min_weight", "max_weight"]);
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)throw new Error('Invalid animal query');
 const params=new URLSearchParams({tab:'available',page:'1'});
 for(const [key,item] of Object.entries(value)){if(typeof item!=='string')throw new Error('Invalid animal query');params.set(key,item);}
 return parsePublicAnimalsQuery(params);
}
export function publicAnimalsPageUrl(input:PublicAnimalsQuery):string{
 const query=publicAnimalsQuery(input),params=new URLSearchParams({tab:query.tab,page:String(query.page)});
 if(query.q)params.set('q',query.q);
 if(query.species!==null)params.set('species',query.species);
 if(query.sex!==null)params.set('sex',query.sex);
 for(const [native,key] of [['min_age','minAge'],['max_age','maxAge'],['min_weight','minWeight'],['max_weight','maxWeight']] as const)if(query[key]!==null)params.set(native,String(query[key]));
 return '/public/animals?'+params;
}
/** Primitive keys share this receipt only within the React renderer request. */
export const loadPublicAnimalsPage=cache(async(tab:PublicAnimalsQuery['tab'],page:number,q:string,species:string|null,sex:PublicAnimalsQuery['sex'],minAge:number|null,maxAge:number|null,minWeight:number|null,maxWeight:number|null):Promise<PublicAnimalsPageResult>=>{
 let query:PublicAnimalsQuery;try{query=publicAnimalsQuery({tab,page,q,species,sex,minAge,maxAge,minWeight,maxWeight});}catch{return {kind:'not-found'};}
 try{
  const result=await new PostgresLegacyPublicReadRepository(cmsPostgresRuntime().pool).animals(query);
  result.items.forEach(item=>Object.freeze(item));Object.freeze(result.items);return {kind:'ready',page:Object.freeze(result)};
 }catch(error){
  if(error instanceof PublicContentSourceError){if(error.status===400||error.status===404)return {kind:'not-found'};if(error.status===409)return {kind:'changed'};}
  return {kind:'unavailable'};
 }
});
