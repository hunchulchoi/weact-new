/** Anonymous native receipt. Plain strings are escaped text, never trusted HTML. */
export type PublicContentReceipt={
 publicId:string;
 version:string;
 kind:'story'|'notice'|'report';
 category:'rescue'|'animal_updates'|'press'|'notice'|'report';
 title:string;
 summary:string;
 bodyText:string;
 publishedAt:string|null;
 modifiedAt:string;
 publication:'published';
};
/** Next display contract; URL is generated locally, not accepted from native JSON. */
export type PublicContent=PublicContentReceipt&{url:string;textOnly:true};
