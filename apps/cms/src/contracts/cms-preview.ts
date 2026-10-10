/** Unsaved, read-only preview. Identity is carried in the fixed route, not its JSON body. */
import type {CmsPreviewMediaInput} from './cms-preview-media';
export type CmsPreviewInput={resource:string;version:string;title:string;html:string};
export type CmsPreviewPhoto=Pick<CmsPreviewMediaInput,'attachment'|'uuid'|'assetVersion'|'sha'>&{index:number;alt:string};
export type CmsPreviewResult=CmsPreviewInput&{id:string;photos?:CmsPreviewPhoto[]};
export const CMS_PREVIEW_MAX_HTML_BYTES=2*1024*1024;
export const CMS_PREVIEW_MAX_JSON_BYTES=6*CMS_PREVIEW_MAX_HTML_BYTES+65536;
