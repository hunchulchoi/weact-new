/** Read-only current-page photo metadata; domain owner and media asset IDs differ. */
export type DomainAnimalThumbnailOwner={id:string;version:number};
export type DomainAnimalThumbnailManifest={sha:string;width:number;height:number;byteSize:number};
export type DomainAnimalThumbnail={assetId:string;assetVersion:number;alt:string|null;manifest:DomainAnimalThumbnailManifest};
export type DomainAnimalThumbnailItem=DomainAnimalThumbnailOwner&{thumbnail:DomainAnimalThumbnail|null};
export type DomainAnimalThumbnails={items:DomainAnimalThumbnailItem[]};
export const ANIMAL_THUMBNAIL_MAX_OWNERS=24;
export const ANIMAL_THUMBNAIL_MAX_RESPONSE_BYTES=512*1024;
