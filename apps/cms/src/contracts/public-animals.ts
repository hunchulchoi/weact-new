export type PublicAnimalTab='available'|'preparing'|'adopted'|'honorary';
export type PublicAnimalSex='male'|'female'|'unknown';
/** Required, normalized filters. The native endpoint has no explicit version receipt. */
export type PublicAnimalsQuery={tab:PublicAnimalTab;page:number;q:string;species:string|null;sex:PublicAnimalSex|null;minAge:number|null;maxAge:number|null;minWeight:number|null;maxWeight:number|null};
export type PublicAnimal={publicId:string;name:string;species:string;sex:PublicAnimalSex;neuterStatus:'neutered'|'intact'|'scheduled'|'unknown';breedLabel:string|null;sizeLabel:string|null;birthDate:string|null;birthPrecision:'exact'|'month'|'year'|'estimated'|'unknown';ageMonths:number|null;weightKg:number|null;adoptionStatus:'available'|'adopted';applicationStatus:'open'|'under_review'|'closed';isHallOfFame:boolean;url:string};
/** Ordered plain list, not an editable owner/CAS receipt or a photo/application grant. */
export type PublicAnimalsPage={tab:PublicAnimalTab;page:number;perPage:24;total:number;hasMore:boolean;items:PublicAnimal[]};
