import 'server-only';
import {cache} from 'react';
import type {PublicRichPageReceipt} from '@/contracts/public-rich-page';
import {publicPageSlug} from './public-page-value';
import {publicRichPageValue} from './public-rich-page-value';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {PostgresLegacyPublicReadRepository} from '@/infrastructure/postgres-legacy-public-read-repository';
import {PublicContentSourceError} from './public-content-error';
export type PublicRichPagePageResult={kind:'ready';content:PublicRichPageReceipt}|{kind:'not-found'}|{kind:'changed'}|{kind:'unavailable'};
/** Renderer-request only slug cache. PostgreSQL is the sole source; no WP fallback. */
export const loadPublicRichPagePage=cache(async(page:string):Promise<PublicRichPagePageResult>=>{
 if(!publicPageSlug(page))return {kind:'not-found'};
 try{
  const content=await new PostgresLegacyPublicReadRepository(cmsPostgresRuntime().pool).page(page);
  return content?{kind:'ready',content:publicRichPageValue(content,page)}:{kind:'not-found'};
 }catch(error){if(error instanceof PublicContentSourceError){if(error.status===400||error.status===404)return {kind:'not-found'};if(error.status===409)return {kind:'changed'};}return {kind:'unavailable'};}
});
