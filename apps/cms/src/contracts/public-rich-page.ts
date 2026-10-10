import type {PublicPageSlug} from './public-page';
import type {PublicRichDocument} from './public-rich-body';
/** Already projected native body: media/links are deliberately omitted. */
export type PublicRichPageReceipt={page:PublicPageSlug;version:string;title:string;summary:string;document:PublicRichDocument;omittedMedia:number;omittedLinks:number;publishedAt:string|null;modifiedAt:string;publication:'published'};
