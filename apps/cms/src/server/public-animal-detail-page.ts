import 'server-only';
import {cache} from 'react';
import type {PublicAnimalDetail} from '@/contracts/public-animal-detail';
import {publicContentId} from './public-content-value';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {PostgresLegacyPublicReadRepository} from '@/infrastructure/postgres-legacy-public-read-repository';
import {PublicContentSourceError} from './public-content-error';
export type PublicAnimalDetailPageResult={kind:'ready';animal:PublicAnimalDetail}|{kind:'not-found'}|{kind:'changed'}|{kind:'unavailable'};
/** Request-scoped React cache keyed by UUID. PostgreSQL is the sole public source. */
export const loadPublicAnimalDetailPage=cache(async(id:string):Promise<PublicAnimalDetailPageResult>=>{
 if(!publicContentId(id))return {kind:'not-found'};
 try{
  const animal=await new PostgresLegacyPublicReadRepository(cmsPostgresRuntime().pool).animalDetail(id);
  if(!animal)return {kind:'not-found'};
  // The source owns complete validation. Refuse an unexpected internal owner
  // before producing name/SEO output even if a substitute adapter is injected.
  if(!animal||animal.publicId!==id||typeof animal.name!=='string'||!animal.name.isWellFormed()||animal.name===''||[...animal.name].length>120||new TextEncoder().encode(animal.name).length>480||/[\u0000-\u001f\u007f]/.test(animal.name)||!Array.isArray(animal.relatedContents))return {kind:'unavailable'};
  for(const item of animal.relatedContents)Object.freeze(item);Object.freeze(animal.relatedContents);
  return {kind:'ready',animal:Object.freeze(animal)};
 }catch(error){
  if(error instanceof PublicContentSourceError){if(error.status===400||error.status===404)return {kind:'not-found'};if(error.status===409)return {kind:'changed'};}
  return {kind:'unavailable'};
 }
});
