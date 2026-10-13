import type {PublicAnimal} from './public-animals';
/** Original native SQL datetime, including microseconds; null remains unknown. */
export type PublicAnimalRelatedContent={publicId:string;title:string;summary:string;publishedAt:string|null;relation:'rescue'|'update'|'adoption_review';url:string};
/** Plain public facts only. No invented owner version, media or application grant. */
export type PublicAnimalDetail=PublicAnimal&{adoptionApplicationUrl?:string|null;fosterApplicationUrl?:string|null;healthText:string|null;personalityText:string|null;careNotes:string|null;rescueBackground:string|null;rescueDate:string|null;rescueLocation:string|null;rescueProject:string|null;relatedContents:PublicAnimalRelatedContent[]};
