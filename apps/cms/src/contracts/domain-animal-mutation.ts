/** Browser and server share canonical native name rules; credentials are never input. */
export type AnimalNameMutationInput={version:number;name:string;mutationId:string};
export const MAX_ANIMAL_MUTATION_VERSION=9007199254740990;
export function normalizeAnimalName(value:unknown):string{
 if(typeof value!=='string'||!value.isWellFormed()||/[\u0000-\u001f\u007f]/.test(value))throw new Error('Invalid animal name');
 const name=value.replace(/^ +| +$/g,'');
 if(Array.from(name).length<1||Array.from(name).length>120||new TextEncoder().encode(name).byteLength>480)throw new Error('Invalid animal name');
 return name;
}
export function animalNameMutationInput(value:unknown):AnimalNameMutationInput{
 if(!value||typeof value!=='object'||Array.isArray(value))throw new Error('Invalid animal mutation');
 const v=value as Record<string,unknown>,keys=['version','name','mutationId'];
 if(Object.keys(v).length!==keys.length||keys.some(key=>!Object.hasOwn(v,key))||!Number.isSafeInteger(v.version)
  ||(v.version as number)<1||(v.version as number)>MAX_ANIMAL_MUTATION_VERSION||typeof v.mutationId!=='string'
  ||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v.mutationId))throw new Error('Invalid animal mutation');
 return {version:v.version as number,name:normalizeAnimalName(v.name),mutationId:v.mutationId};
}
