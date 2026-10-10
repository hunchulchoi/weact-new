import {isCmsPhotoAttrs,type CmsPhotoAttrs} from './editor/cms-photo';
const KEYS=['attachment','uuid','version','sha','src','alt','caption'];
/** Thumbnail identities use the same private derivative protocol as document photos. */
export function validateLinkCardThumbnail(value:unknown,owner?:{resource:string;id:string}):CmsPhotoAttrs|null {
  if(!value || typeof value!=='object' || Array.isArray(value))return null;
  const row=value as Record<string,unknown>;
  if(Object.keys(row).length!==KEYS.length || KEYS.some(key=>!Object.hasOwn(row,key)))return null;
  const photo=row as CmsPhotoAttrs;
  if(photo.caption!=='' || !isCmsPhotoAttrs(photo))return null;
  const query=new URLSearchParams(photo.src.slice('/api/cms/media?'.length));
  if(owner && (query.get('resource')!==owner.resource || query.get('id')!==owner.id))return null;
  return {...photo};
}
