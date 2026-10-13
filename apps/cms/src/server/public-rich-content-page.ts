import 'server-only';
import {cache} from 'react';
import type {PublicRichContentReceipt} from '@/contracts/public-rich-content';
import {publicRichContentId,publicRichContentValue} from './public-rich-content-value';
import {PublicContentSourceError} from './public-content-error';
import {PostgresOwnedPublicContentReader} from '@/infrastructure/postgres-owned-public-content-reader';
import {PostgresLegacyContentCatalog} from '@/infrastructure/postgres-legacy-content-catalog';
import {PostgresLegacyPublicReadRepository} from '@/infrastructure/postgres-legacy-public-read-repository';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
export type PublicRichContentPageResult={kind:'ready';content:PublicRichContentReceipt;showPhoto:boolean;ownedPhotos:{ordinal:number;before:number;alt:string;caption:string}[];inlinePhotos:import('../contracts/legacy-story-photo').LegacyStoryPhotoPlacement[]}|{kind:'not-found'}|{kind:'changed'}|{kind:'unavailable'};
/** Primitive public UUID cache only shares one current source detail across
 * metadata/body within the renderer request. No process cache or text fallback.
 */
export const loadPublicRichContentPage=cache(async(id:string):Promise<PublicRichContentPageResult>=>{
 if(!publicRichContentId(id))return {kind:'not-found'};
 try{
  const pool=cmsPostgresRuntime().pool;
  let content=await new PostgresOwnedPublicContentReader(pool).detail(id);
  let showPhoto=false;
  const ownedPhotos=content===null?[]:(await pool.query(`SELECT ordinal,before_block AS before,alt,caption FROM weact_cms.cms_owned_publication_media WHERE content_id=$1 ORDER BY ordinal`,[id])).rows as {ordinal:number;before:number;alt:string;caption:string}[];
  let inlinePhotos:import('../contracts/legacy-story-photo').LegacyStoryPhotoPlacement[]=[];
  if(content===null){
   const catalogue=new PostgresLegacyContentCatalog(pool);
   content=await catalogue.publicArticle(id);
   if(content!==null){
    const photo=await new PostgresLegacyPublicReadRepository(pool).contentPhoto(id,'card_640');
    inlinePhotos=await catalogue.publicPhotoPlacements(id,content.version);
    showPhoto=inlinePhotos.length===0&&photo?.documentVersion===content.version;
   }
  }
  if(content===null)return {kind:'not-found'};
  return {kind:'ready',content:publicRichContentValue(content,id),showPhoto,inlinePhotos,ownedPhotos};
 }catch(error){if(error instanceof PublicContentSourceError){if(error.status===400||error.status===404)return {kind:'not-found'};if(error.status===409)return {kind:'changed'};}return {kind:'unavailable'};}
});
