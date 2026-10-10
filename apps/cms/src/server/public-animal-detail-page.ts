import 'server-only';
import {cache} from 'react';
import type {PublicAnimalDetail} from '@/contracts/public-animal-detail';
import {loadConfig} from './config';
import {publicContentId} from './public-content-value';
import {PublicAnimalDetailSource,PublicAnimalDetailSourceError} from './public-animal-detail-source';
export type PublicAnimalDetailPageResult={kind:'ready';animal:PublicAnimalDetail}|{kind:'not-found'}|{kind:'changed'}|{kind:'unavailable'};
/** Request-scoped React cache keyed by primitive UUID. The source performs two
 * fresh anonymous native reads under one 5s budget; metadata/body share them.
 * This is not a persistent publication/owner cache or a mutation CAS receipt.
 */
export const loadPublicAnimalDetailPage=cache(async(id:string):Promise<PublicAnimalDetailPageResult>=>{
 if(!publicContentId(id))return {kind:'not-found'};
 try{
  const animal=await new PublicAnimalDetailSource(loadConfig().sourceOrigin).detail(id);
  // The source owns complete validation. Refuse an unexpected internal owner
  // before producing name/SEO output even if a substitute adapter is injected.
  if(!animal||animal.publicId!==id||typeof animal.name!=='string'||!animal.name.isWellFormed()||animal.name===''||[...animal.name].length>120||new TextEncoder().encode(animal.name).length>480||/[\u0000-\u001f\u007f]/.test(animal.name)||!Array.isArray(animal.relatedContents))return {kind:'unavailable'};
  for(const item of animal.relatedContents)Object.freeze(item);Object.freeze(animal.relatedContents);
  return {kind:'ready',animal:Object.freeze(animal)};
 }catch(error){
  if(error instanceof PublicAnimalDetailSourceError){if(error.status===400||error.status===404)return {kind:'not-found'};if(error.status===409)return {kind:'changed'};}
  return {kind:'unavailable'};
 }
});
