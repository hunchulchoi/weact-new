import {ANIMAL_STATES} from './domain-animals';
import {MAX_ANIMAL_MUTATION_VERSION} from './domain-animal-mutation';
import type {AnimalStateAxis} from './domain-animal-history';

/** State writes are independent of the existing name-only request and permission. */
type MutationBase={version:number;reason:string;mutationId:string};
export type AnimalStateMutationInput={
 [Axis in AnimalStateAxis]:MutationBase & {axis:Axis;value:(typeof ANIMAL_STATES)[Axis][number]}
}[AnimalStateAxis];

/** First-slice server authority only; omitted authority never inherits name canEdit. */
export type AnimalStateAuthority={adoption:boolean;application:boolean};

function exactRecord(value:unknown,keys:readonly string[]):Record<string,unknown>|null{
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const actual=Reflect.ownKeys(value);
 if(actual.length!==keys.length||actual.some(key=>typeof key!=='string'||!keys.includes(key))
  ||keys.some(key=>!Object.hasOwn(value,key)))return null;
 return value as Record<string,unknown>;
}

/** Animal::transition bounds the original reason, then uses PHP ASCII trim. */
export function normalizeAnimalStateReason(value:unknown):string{
 if(typeof value!=='string'||!value.isWellFormed()||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value)
  ||Array.from(value).length>500||new TextEncoder().encode(value).byteLength>2000)throw new Error('Invalid animal state reason');
 const reason=value.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g,'');
 if(reason==='')throw new Error('Invalid animal state reason');
 return reason;
}

/** Valid shape is not a grant or a client substitute for the native transition. */
export function animalStateMutationInput(value:unknown):AnimalStateMutationInput{
 const input=exactRecord(value,['version','axis','value','reason','mutationId']);
 if(!input||!Number.isSafeInteger(input.version)||(input.version as number)<1
  ||(input.version as number)>MAX_ANIMAL_MUTATION_VERSION||typeof input.axis!=='string'
  ||!Object.hasOwn(ANIMAL_STATES,input.axis)||typeof input.value!=='string'
  ||!(ANIMAL_STATES[input.axis as AnimalStateAxis] as readonly string[]).includes(input.value)
  ||typeof input.mutationId!=='string'
  ||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(input.mutationId))throw new Error('Invalid animal state mutation');
 let reason:string;
 try{reason=normalizeAnimalStateReason(input.reason);}catch{throw new Error('Invalid animal state mutation');}
 return {version:input.version as number,axis:input.axis as AnimalStateAxis,value:input.value,reason,mutationId:input.mutationId} as AnimalStateMutationInput;
}

export function canChangeAnimalState(authority:unknown,axis:string):boolean{
 const value=exactRecord(authority,['adoption','application']);
 if(!value||typeof value.adoption!=='boolean'||typeof value.application!=='boolean')return false;
 return axis==='adoption'?value.adoption:axis==='application'?value.application:false;
}
