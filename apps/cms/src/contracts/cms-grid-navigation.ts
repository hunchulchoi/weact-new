import type {CmsFilters} from './cms';
/** URL state only; no rows, editor HTML, credentials or operation permissions. */
export type CmsGridNavigation={resource:string|null;id:string|null;filters:CmsFilters;page:number};
export const DEFAULT_CMS_FILTERS:Readonly<CmsFilters>=Object.freeze({q:'',status:'all',sort:'modified_desc'});
