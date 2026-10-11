import type {OwnedCmsDraft,OwnedDraftResource} from './owned-cms-draft';
import type {PublicRichBodyValue} from './public-rich-body';

export type OwnedDraftPreviewInput={resource:OwnedDraftResource;id:string;version:number};
/** Inject the authorized OwnedCmsDraftService, never a raw repository/WP fallback. */
export interface OwnedDraftPreviewReader{read(input:{resource:OwnedDraftResource;id:string}):Promise<OwnedCmsDraft|null>}
/** Trusted source-neutral conversion boundary; no raw HTML display, URL fetching,
 * shortcode execution or media grant. Must preserve supported original structure
 * and return canonical safe display JSON with explicit omission counts. The
 * existing WP-specific prepareForEditor pipeline does NOT implement this port. */
export interface OwnedDraftPreviewRenderer{render(body:string):Promise<PublicRichBodyValue>}
/** Private stored draft receipt only, not a public/publication grant. Metadata
 * declares requirements for a future route; no HTTP headers are emitted here. */
export type OwnedDraftPreview={id:string;resource:OwnedDraftResource;version:number;title:string;body:PublicRichBodyValue;publication:'draft';access:'owner-only';cacheControl:'private, no-store';robots:'noindex, nofollow'};
