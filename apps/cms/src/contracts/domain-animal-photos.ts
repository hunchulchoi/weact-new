/** Domain photo identities are independent of WordPress attachment identities. */
export const ANIMAL_PHOTO_PROCESSING=['pending','processing','ready','failed','quarantined','deleted'] as const;
export const ANIMAL_PHOTO_RIGHTS=['pending','authorized','self_created','rejected'] as const;
export const ANIMAL_PHOTO_VARIANTS=['card_320','detail_960'] as const;
// Covers40 captions including native JSON Unicode escaping; per-field limits stay strict.
export const MAX_ANIMAL_PHOTO_RESPONSE_BYTES=4*1024*1024;
export type AnimalPhotoVariant=typeof ANIMAL_PHOTO_VARIANTS[number];
export type DomainAnimalPhotoManifest={sha:string;width:number;height:number;byteSize:number};
export type DomainAnimalPhoto={assetId:string;assetVersion:number;alt:string|null;caption?:string|null;processingStatus:typeof ANIMAL_PHOTO_PROCESSING[number];rightsStatus:typeof ANIMAL_PHOTO_RIGHTS[number];variants:Record<AnimalPhotoVariant,DomainAnimalPhotoManifest>|null};
export type DomainAnimalPhotos={id:string;version:number;items:DomainAnimalPhoto[]};
