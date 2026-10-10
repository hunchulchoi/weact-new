import 'server-only';
import type {CmsMediaIdentity} from '@/contracts/media';
import type {CmsMediaLibraryItem} from '@/contracts/media-library';
import {normalizeEditorMediaUrl} from '@/lib/cms-editor-media-url';
import {record,textValue} from './source-contract';

export function featuredIdentity(value:unknown,owner:{resource:string;id:string},variant='detail_960'):CmsMediaIdentity {
  const row=record(value);
  const keys=['resource','id','attachment','uuid','version','sha','variant'];
  if(Object.keys(row).length!==7 || Object.keys(row).some(k=>!keys.includes(k)) || row.resource!==owner.resource || row.id!==owner.id
    || row.variant!==variant || !Number.isSafeInteger(row.attachment) || (row.attachment as number)<1
    || !Number.isSafeInteger(row.version) || (row.version as number)<1 || typeof row.uuid!=='string' || typeof row.sha!=='string')throw new Error();
  if(!normalizeEditorMediaUrl('/api/cms/media?'+new URLSearchParams({resource:owner.resource,id:owner.id,attachment:String(row.attachment),uuid:row.uuid,version:String(row.version),sha:row.sha,variant})))throw new Error();
  return {resource:owner.resource,id:owner.id,attachment:row.attachment as number,uuid:row.uuid,version:row.version as number,sha:row.sha,variant:variant as CmsMediaIdentity['variant']};
}
/** Source responses are reduced to public derivative identity fields before reaching the client. */
export function featuredPhotoValue(value:unknown,owner:{resource:string;id:string}):CmsMediaLibraryItem|null {
  if(value===null)return null;
  const row=record(value);
  if(!Number.isSafeInteger(row.id) || (row.id as number)<1 || !Number.isSafeInteger(row.width) || (row.width as number)<1 || (row.width as number)>960
    || !Number.isSafeInteger(row.height) || (row.height as number)<1 || (row.height as number)>16384)throw new Error();
  const image=featuredIdentity(row.image,owner),thumbnail=featuredIdentity(row.thumbnail,owner,'card_320');
  if(image.attachment!==row.id || thumbnail.attachment!==row.id || image.uuid!==thumbnail.uuid || image.version!==thumbnail.version)throw new Error();
  return {id:row.id as number,alt:textValue(row.alt,2000),caption:textValue(row.caption,4000),width:row.width as number,height:row.height as number,image,thumbnail};
}
