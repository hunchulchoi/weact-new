import type {OwnedDraftResource} from './owned-cms-draft';

export const OWNED_CMS_MEDIA_VARIANTS=['card_320','card_640','detail_960','detail_1600'] as const;
export type OwnedCmsMediaVariant=typeof OWNED_CMS_MEDIA_VARIANTS[number];
export type OwnedCmsMediaMime='image/jpeg'|'image/png'|'image/webp';
export type OwnedCmsMediaManifest={
 assetId:string;draftId:string;ownerActorId:string;assetVersion:1;createdAt:string;
 original:{objectKey:string;sha256:string;mimeType:OwnedCmsMediaMime;byteSize:number};
 variants:Record<OwnedCmsMediaVariant,{objectKey:string;sha256:string;mimeType:'image/webp';byteSize:number;width:number;height:number}>;
};
/** Names and capabilities are deliberately absent: there is no verified admin/media grant yet. */
export type OwnedCmsMediaDraftOwner={id:string;resource:OwnedDraftResource;authorId:string;status:'draft'};
export type OwnedCmsMediaReceipt={actorId:string;draftId:string;mutationId:string;requestHash:string;assetId:string};
export type OwnedCmsMediaLibraryItem={assetId:string;assetVersion:1;createdAt:string;rightsStatus:'pending';variants:Record<OwnedCmsMediaVariant,{sha256:string;width:number;height:number;byteSize:number}>};
export type OwnedCmsMediaLibrary={draftId:string;items:OwnedCmsMediaLibraryItem[];hasMore:boolean};
export interface OwnedCmsMediaTransaction{
 lockDraft(id:string):Promise<OwnedCmsMediaDraftOwner|null>;
 readReceipt(actorId:string,mutationId:string):Promise<OwnedCmsMediaReceipt|null>;
 readManifest(assetId:string):Promise<OwnedCmsMediaManifest|null>;
 listManifests(draftId:string,ownerActorId:string,limit:number):Promise<OwnedCmsMediaManifest[]>;
 insert(manifest:OwnedCmsMediaManifest,receipt:OwnedCmsMediaReceipt):Promise<boolean>;
}
export interface OwnedCmsMediaRepository{
 /** Serializes a mutation key until commit. It must run once and roll back callback failures. */
 transaction<T>(actorId:string,mutationId:string,callback:(tx:OwnedCmsMediaTransaction)=>Promise<T>):Promise<T>;
}
