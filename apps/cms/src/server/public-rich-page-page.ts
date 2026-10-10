import 'server-only';
import {cache} from 'react';
import type {PublicRichPageReceipt} from '@/contracts/public-rich-page';
import {loadConfig} from './config';
import {publicPageSlug} from './public-page-value';
import {publicRichPageValue} from './public-rich-page-value';
import {PublicRichPageSource} from './public-rich-page-source';
import {PublicContentSourceError} from './public-content-source';
export type PublicRichPagePageResult={kind:'ready';content:PublicRichPageReceipt}|{kind:'not-found'}|{kind:'changed'}|{kind:'unavailable'};
/** Renderer-request only primitive slug cache. Each source detail already checks
 * two fresh whole native receipts, without persistent cache or text fallback.
 */
export const loadPublicRichPagePage=cache(async(page:string):Promise<PublicRichPagePageResult>=>{
 if(!publicPageSlug(page))return {kind:'not-found'};
 try{
  const content=await new PublicRichPageSource(loadConfig().sourceOrigin).detail(page);
  return {kind:'ready',content:publicRichPageValue(content,page)};
 }catch(error){if(error instanceof PublicContentSourceError){if(error.status===400||error.status===404)return {kind:'not-found'};if(error.status===409)return {kind:'changed'};}return {kind:'unavailable'};}
});
