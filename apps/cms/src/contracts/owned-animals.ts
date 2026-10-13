export type OwnedAnimalSpecies='dog'|'cat'|'other';
export type OwnedAnimalFields={name:string;species:OwnedAnimalSpecies;description:string;bodyHtml?:string;photos?:string[]};
export type OwnedAnimalRecord=OwnedAnimalFields&{id:string;version:number;publication:'draft';updatedAt:string};
export type OwnedAnimalPage={items:OwnedAnimalRecord[];operations:{view:true;create:boolean;edit:boolean};asOf:string};
export type OwnedAnimalSaveInput=OwnedAnimalFields&{id:string|null;version:number|null;mutationId:string};
