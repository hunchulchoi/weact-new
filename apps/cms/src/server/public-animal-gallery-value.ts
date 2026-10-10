import 'server-only';
import {createHash} from 'node:crypto';
import type {PublicAnimalGalleryMetadata} from '@/contracts/public-animal-gallery';
import {publicAnimalDetailValue} from './public-animal-detail-value';
const UUID='[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}';
/** Validate the full native public receipt before dropping all media grants and other body facts. */
export function publicAnimalGalleryValue(wire:unknown,id:string,origin:string):PublicAnimalGalleryMetadata{
 publicAnimalDetailValue(wire,id);
 const gallery=(wire as {gallery:{url:string;alt:string;width:number;height:number}[]}).gallery;
 const route=new RegExp('^/wp-json/weact/v1/media/animal/('+UUID+')/([1-9][0-9]{0,15})/('+UUID+')/v([1-9][0-9]{0,15})/([a-f0-9]{64})/card_640\\.webp$');
 return {publicId:id,galleryVersion:createHash('sha256').update(JSON.stringify(wire)).digest('hex'),photos:gallery.map((photo,position)=>{
  const url=new URL(photo.url),match=route.exec(url.pathname);
  if(![origin,'https://weact-new.devfor.link'].includes(url.origin)||url.username||url.password||url.search||url.hash||photo.url!==url.origin+url.pathname||!match||match[1]!==id||!Number.isSafeInteger(Number(match[2]))||!Number.isSafeInteger(Number(match[4]))||photo.width>640||photo.width*photo.height>40000000)throw new Error('Invalid public animal gallery');
  return {position,alt:photo.alt,width:photo.width,height:photo.height};
 })};
}
