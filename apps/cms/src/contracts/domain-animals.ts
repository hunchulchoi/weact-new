/** Domain identities/state axes are independent of WordPress posts and attachment UUIDs. */
export const ANIMAL_STATES={
 protection:['in_care','deceased'],adoption:['available','adopted'],application:['open','under_review','closed'],publication:['draft','published','hidden','archived'],
} as const;
export const ANIMAL_PUBLIC_TABS=['available','preparing','adopted','honorary'] as const;
export type AnimalPublicTab=typeof ANIMAL_PUBLIC_TABS[number];
export type DomainAnimalFilters={q:string;offset:number;protection:''|typeof ANIMAL_STATES.protection[number];adoption:''|typeof ANIMAL_STATES.adoption[number];application:''|typeof ANIMAL_STATES.application[number];publication:''|typeof ANIMAL_STATES.publication[number];publicTab:''|AnimalPublicTab};
export const EMPTY_ANIMAL_FILTERS:DomainAnimalFilters={q:'',offset:0,protection:'',adoption:'',application:'',publication:'',publicTab:''};
export type DomainAnimalSummary={id:string;version:number;name:string;species:string;protection:typeof ANIMAL_STATES.protection[number];adoption:typeof ANIMAL_STATES.adoption[number];application:typeof ANIMAL_STATES.application[number];publication:typeof ANIMAL_STATES.publication[number];isPublic:boolean;publicTab:AnimalPublicTab|null;updatedAt:string;canEdit:false};
export type DomainAnimalPage={items:DomainAnimalSummary[];total:number;offset:number;limit:24;hasMore:boolean};
export const ANIMAL_NOTE_KEYS=['breed','size','birthDate','rescueDate','rescueLocation','rescueProject','health','personality','care','rescueBackground'] as const;
export type DomainAnimalDetail=Omit<DomainAnimalSummary,'canEdit'> & {canEdit:boolean;canChangeState?:import('./domain-animal-state').AnimalStateAuthority;sex:'male'|'female'|'unknown';notes:Record<typeof ANIMAL_NOTE_KEYS[number],string|null>};
