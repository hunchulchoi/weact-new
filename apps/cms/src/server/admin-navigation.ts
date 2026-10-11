import 'server-only';
import {ANIMAL_STATES,ANIMAL_PUBLIC_TABS,EMPTY_ANIMAL_FILTERS,type DomainAnimalFilters} from '@/contracts/domain-animals';
import {RESOURCE_IDS} from './source-contract';
import {CmsSourceError} from './cms-source-error';
export type AdminQuery=Record<string,string|string[]|undefined>;
const invalid=()=>new CmsSourceError('INVALID_REQUEST',400);
export function animalNavigation(query:AdminQuery):DomainAnimalFilters{
 const filters={...EMPTY_ANIMAL_FILTERS};
 const allowed={protection:ANIMAL_STATES.protection,adoption:ANIMAL_STATES.adoption,application:ANIMAL_STATES.application,publication:ANIMAL_STATES.publication,publicTab:ANIMAL_PUBLIC_TABS};
 for(const [key,value] of Object.entries(query)){
  if(!Object.hasOwn(allowed,key) || typeof value!=='string' || !(allowed[key as keyof typeof allowed] as readonly string[]).includes(value))throw invalid();
  (filters as Record<string,unknown>)[key]=value;
 }
 return filters;
}
export function contentNavigation(query:AdminQuery):{resource:string|null;id:string|null}{
 if(Object.keys(query).some(key=>key!=='resource' && key!=='id'))throw invalid();
 const resource=query.resource??null,id=query.id??null;
 if(resource!==null && (typeof resource!=='string' || !(RESOURCE_IDS as readonly string[]).includes(resource)))throw invalid();
 if(id!==null && (resource===null || typeof id!=='string' || !/^wp:[1-9][0-9]{0,15}$/.test(id) || !Number.isSafeInteger(Number(id.slice(3)))))throw invalid();
 return {resource:resource as string|null,id:id as string|null};
}
