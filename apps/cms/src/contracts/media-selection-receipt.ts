import type {CmsMediaUploadQuery,CmsMediaUploadResult} from './media-upload';
import type {CmsMediaIdentity} from './media';
/** Client selection evidence from an already validated upload response. No credentials or server grants. */
export type CmsMediaSelectionReceipt={query:CmsMediaUploadQuery;result:CmsMediaUploadResult};
/** Immutable local eligibility; documentVersion is not the image asset's version. */
export type CmsCurrentMediaReceipt=Readonly<{resource:string;id:string;documentVersion:string;mutationId:string;expiresAt:number;image:CmsMediaIdentity}>;
