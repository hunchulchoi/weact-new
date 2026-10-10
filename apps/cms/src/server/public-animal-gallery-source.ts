import 'server-only';
import type {PublicAnimalGalleryMetadata} from '@/contracts/public-animal-gallery';
import {PublicAnimalPhotoSource} from './public-animal-photo-source';
/** Anonymous current gallery; the shared bounded reader keeps the full two-read receipt fence. */
export class PublicAnimalGallerySource{
 private readonly source:PublicAnimalPhotoSource;
 constructor(origin:string,fetcher:(input:string,init:RequestInit)=>Promise<Response>=fetch){this.source=new PublicAnimalPhotoSource(origin,fetcher);}
 gallery(publicId:string,signal?:AbortSignal):Promise<PublicAnimalGalleryMetadata>{return this.source.gallery(publicId,signal);}
}
