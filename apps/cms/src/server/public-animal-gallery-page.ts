import 'server-only';
import {cache} from 'react';
import type {PublicAnimalGalleryMetadata} from '@/contracts/public-animal-gallery';
import {publicContentId} from './public-content-value';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import {PostgresLegacyPublicReadRepository} from '@/infrastructure/postgres-legacy-public-read-repository';
import {PublicContentSourceError} from './public-content-error';
export type PublicAnimalGalleryPageResult={kind:'ready';metadata:PublicAnimalGalleryMetadata}|{kind:'not-found'}|{kind:'changed'}|{kind:'unavailable'};
function exact(value:unknown,keys:string[]):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.getPrototypeOf(value)===Object.prototype&&Reflect.ownKeys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));}
function valid(value:unknown,id:string):value is PublicAnimalGalleryMetadata{
 if(!exact(value,['publicId','galleryVersion','photos'])||value.publicId!==id||typeof value.galleryVersion!=='string'||!/^[a-f0-9]{64}$/.test(value.galleryVersion)||!Array.isArray(value.photos)||value.photos.length>40)return false;
 return value.photos.every((photo,position)=>exact(photo,['position','alt','width','height'])&&photo.position===position&&!Object.is(photo.position,-0)&&typeof photo.alt==='string'&&photo.alt.isWellFormed()&&[...photo.alt].length<=500&&new TextEncoder().encode(photo.alt).byteLength<=2000&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(photo.alt)&&typeof photo.width==='number'&&Number.isSafeInteger(photo.width)&&photo.width>=1&&photo.width<=640&&typeof photo.height==='number'&&Number.isSafeInteger(photo.height)&&photo.height>=1&&photo.height<=16384&&photo.width*photo.height<=40000000);
}
/** Renderer request cache only, keyed by primitive UUID. Source retains its full
 * native two-read fence; this does not make separate detail/photo reads atomic.
 */
export const loadPublicAnimalGalleryPage=cache(async(id:string):Promise<PublicAnimalGalleryPageResult>=>{
 if(!publicContentId(id))return {kind:'not-found'};
 try{
  const metadata=await new PostgresLegacyPublicReadRepository(cmsPostgresRuntime().pool).animalGallery(id);
  if(!metadata)return {kind:'not-found'};
  if(!valid(metadata,id))return {kind:'unavailable'};
  for(const photo of metadata.photos)Object.freeze(photo);Object.freeze(metadata.photos);
  return {kind:'ready',metadata:Object.freeze(metadata)};
 }catch(error){
  if(error instanceof PublicContentSourceError){if(error.status===400||error.status===404)return {kind:'not-found'};if(error.status===409)return {kind:'changed'};}
  return {kind:'unavailable'};
 }
});
