import 'server-only';
import type {AdminQuery} from './admin-navigation';
import {parseAnimalGridQuery,type AnimalGridNavigation} from '@/lib/animal-grid-navigation';
import {CmsSourceError} from './wordpress-source';
export function animalGridNavigation(query:AdminQuery):AnimalGridNavigation{
 try{return parseAnimalGridQuery(query);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
}
