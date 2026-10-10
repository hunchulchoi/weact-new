import 'server-only';
import {cache} from 'react';
import type {PublicPageReceipt} from '@/contracts/public-page';
import {loadConfig} from './config';
import {publicPageSlug} from './public-page-value';
import {PublicPageSource} from './public-page-source';
import {PublicContentSourceError} from './public-content-source';
export type PublicPagePageResult=
 |{kind:'ready';content:PublicPageReceipt}
 |{kind:'not-found'}
 |{kind:'changed'}
 |{kind:'unavailable'};
/** Primitive-key React cache shares metadata/body only within one renderer request.
 * Each detail() already performs two fresh native reads, without persistent cache.
 */
export const loadPublicPagePage=cache(async(page:string):Promise<PublicPagePageResult>=>{
 if(!publicPageSlug(page))return{kind:'not-found'};
 try{
  const content=await new PublicPageSource(loadConfig().sourceOrigin).detail(page);
  return{kind:'ready',content:Object.freeze(content)};
 }catch(error){
  if(error instanceof PublicContentSourceError){
   if(error.status===400||error.status===404)return{kind:'not-found'};
   if(error.status===409)return{kind:'changed'};
  }
  return{kind:'unavailable'};
 }
});
