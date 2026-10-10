/** Anonymous native page receipt; plain strings never authorize HTML or media. */
export type PublicPageSlug='about'|'volunteer'|'donate'|'stories';
export type PublicPageReceipt={
 page:PublicPageSlug;
 version:string;
 title:string;
 summary:string;
 bodyText:string;
 publishedAt:string|null;
 modifiedAt:string;
 publication:'published';
};
