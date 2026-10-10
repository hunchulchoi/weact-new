import type {LinkMetadataInput} from './link-metadata';
import type {CmsMediaUploadResult} from './media-upload';
export type LinkThumbnailInput=LinkMetadataInput & {mutationId:string};
/** Only a managed pending upload is exposed; remote image URLs remain server-only. */
export type LinkThumbnailResult={upload:CmsMediaUploadResult|null};
