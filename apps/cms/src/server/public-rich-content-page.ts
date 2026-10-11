import 'server-only';
import {cache} from 'react';
import type {PublicRichContentReceipt} from '@/contracts/public-rich-content';
import {loadConfig} from './config';
import {publicRichContentId,publicRichContentValue} from './public-rich-content-value';
import {PublicRichContentSource} from './public-rich-content-source';
import {PublicContentSourceError} from './public-content-source';
import {PostgresOwnedPublicContentReader} from '@/infrastructure/postgres-owned-public-content-reader';
import {PostgresLegacyContentCatalog} from '@/infrastructure/postgres-legacy-content-catalog';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
export type PublicRichContentPageResult={kind:'ready';content:PublicRichContentReceipt;showPhoto:boolean}|{kind:'not-found'}|{kind:'changed'}|{kind:'unavailable'};
/** Primitive public UUID cache only shares one current source detail across
 * metadata/body within the renderer request. No process cache or text fallback.
 */
export const loadPublicRichContentPage=cache(async(id:string):Promise<PublicRichContentPageResult>=>{
 if(!publicRichContentId(id))return {kind:'not-found'};
 try{
  const backend=process.env.WEACT_CMS_PUBLIC_CONTENT_BACKEND??'postgres';
  let content,showPhoto=false;
  if(backend==='postgres'){
   const pool=cmsPostgresRuntime().pool;
   content=await new PostgresOwnedPublicContentReader(pool).detail(id);
   if(content===null)content=await new PostgresLegacyContentCatalog(pool).publicArticle(id);
  }
  else if(backend==='wordpress'){content=await new PublicRichContentSource(loadConfig().sourceOrigin).detail(id);showPhoto=true;}
  else throw new Error('Invalid public content backend');
  if(content===null)return {kind:'not-found'};
  return {kind:'ready',content:publicRichContentValue(content,id),showPhoto};
 }catch(error){if(error instanceof PublicContentSourceError){if(error.status===400||error.status===404)return {kind:'not-found'};if(error.status===409)return {kind:'changed'};}return {kind:'unavailable'};}
});
