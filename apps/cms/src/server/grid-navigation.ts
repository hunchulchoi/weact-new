import 'server-only';
import type {AdminQuery} from './admin-navigation';
import type {CmsGridNavigation} from '@/contracts/cms-grid-navigation';
import {parseCmsGridQuery} from '@/lib/cms-grid-navigation';
import {RESOURCE_IDS} from './source-contract';
import {CmsSourceError} from './wordpress-source';
export function contentGridNavigation(query:AdminQuery):CmsGridNavigation{try{return parseCmsGridQuery(query,RESOURCE_IDS);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}}
