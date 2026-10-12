import {parseCmsGridQuery} from './cms-grid-navigation';
import type {CmsGridNavigation} from '@/contracts/cms-grid-navigation';
export function catalogSelection(query:Record<string,string|string[]|undefined>,resources:readonly string[]):CmsGridNavigation{
 const {id,...list}=query;
 if(id!==undefined&&(typeof id!=='string'||!/^legacy:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)))throw new Error('Invalid catalog identity');
 const selection=parseCmsGridQuery({...list,resource:list.resource??resources[0]},resources);
 if(!selection.resource)throw new Error('No permitted catalog resource');
 return {...selection,id:id??null};
}
export function catalogUrl(selection:CmsGridNavigation,patch:Partial<CmsGridNavigation>={}):string{
 const s={...selection,...patch},p=new URLSearchParams({resource:s.resource??''});
 if(s.id)p.set('id',s.id);if(s.filters.q)p.set('q',s.filters.q);if(s.filters.status!=='all')p.set('status',s.filters.status);if(s.filters.sort!=='modified_desc')p.set('sort',s.filters.sort);if(s.page!==1)p.set('page',String(s.page));
 return '/admin/content?'+p;
}
