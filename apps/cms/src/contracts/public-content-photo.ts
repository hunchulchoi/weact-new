export type PublicContentPhotoVariant='card_320'|'card_640';
/** Current public document receipt, never an arbitrary media URL. */
export type PublicContentPhotoInput={publicId:string;documentVersion:string;variant:PublicContentPhotoVariant};
/** Native anonymous metadata; identities are retained only inside the source. */
export type PublicContentPhotoReceipt=PublicContentPhotoInput&{owner:number;attachment:number;uuid:string;assetVersion:number;sha:string;width:number;height:number;byteSize:number;alt:string};
/** Bytes are emitted only after full decoding and a fresh metadata fence. */
export type PublicContentPhotoResult={bytes:Uint8Array;mime:'image/webp';width:number;height:number;alt:string;sha:string};
export const PUBLIC_CONTENT_PHOTO_MAX_BYTES=20*1024*1024;
