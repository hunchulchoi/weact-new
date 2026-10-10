import type {PublicContentReceipt} from './public-content';
export type PublicStoriesCategory=PublicContentReceipt['category'];
export type PublicStoriesQuery={category:PublicStoriesCategory;page:number};
/** List teasers are native plain text, at most 300 Unicode scalars / 1200 UTF8 bytes. */
export type PublicStoriesItemReceipt=Omit<PublicContentReceipt,'bodyText'>;
export type PublicStoriesReceipt={category:PublicStoriesCategory;layout:'gallery'|'feed'|'board';page:number;perPage:24;hasMore:boolean;items:PublicStoriesItemReceipt[]};
export type PublicStoriesItem=PublicStoriesItemReceipt&{url:string;textOnly:true};
export type PublicStoriesPage=Omit<PublicStoriesReceipt,'items'>&{items:PublicStoriesItem[]};
