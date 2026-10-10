/** Saved canonical attachment only; not a URL or an unsaved upload grant. */
export type CmsPreviewMediaInput={resource:string;id:string;documentVersion:string;attachment:number;uuid:string;assetVersion:number;sha:string};
export type CmsPreviewMediaResult={bytes:Uint8Array;mime:'image/webp';width:number;height:number};
export const CMS_PREVIEW_MEDIA_MAX_BYTES=20*1024*1024;
