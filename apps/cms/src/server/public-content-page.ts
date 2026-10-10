import 'server-only';
import {cache} from 'react';
import type {PublicContent} from '@/contracts/public-content';
import {loadConfig} from './config';
import {publicContentId} from './public-content-value';
import {PublicContentSource,PublicContentSourceError} from './public-content-source';
export type PublicContentPageResult=
 |{kind:'ready';content:PublicContent}
 |{kind:'not-found'}
 |{kind:'changed'}
 |{kind:'unavailable'};
/** React cache is renderer-request scoped, not a persistent publication cache.
 * Metadata and body share one detail() call (which already performs two fresh
 * anonymous native reads under its single five-second deadline).
 */
export const loadPublicContentPage=cache(async(id:string):Promise<PublicContentPageResult>=>{
 if(!publicContentId(id))return {kind:'not-found'};
 try{
  const content=await new PublicContentSource(loadConfig().sourceOrigin).detail(id);
  return {kind:'ready',content:Object.freeze(content)};
 }catch(error){
  if(error instanceof PublicContentSourceError){
   if(error.status===404||error.status===400)return {kind:'not-found'};
   if(error.status===409)return {kind:'changed'};
  }
  return {kind:'unavailable'};
 }
});
