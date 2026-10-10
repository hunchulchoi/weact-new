import type {ANIMAL_STATES} from './domain-animals';
export type AnimalStateAxis=keyof typeof ANIMAL_STATES;
export type DomainAnimalStateChange={axis:AnimalStateAxis;from:string;to:string;reason:string;occurredAt:string};
/** Most recent 50 native state changes; source actor references stay on the server. */
export type DomainAnimalHistory={id:string;version:number;items:DomainAnimalStateChange[]};
