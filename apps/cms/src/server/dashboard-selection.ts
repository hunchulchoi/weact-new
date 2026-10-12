import 'server-only';
import type {DashboardContentMode} from '@/contracts/dashboard';
import type {CmsAdminQuery} from './cms-admin-query';
import {CmsSourceError} from './cms-source-error';
const invalid=()=>new CmsSourceError('INVALID_REQUEST',400);
/** Select only the two dashboard read modes; no actor, resource or inventory parameters. */
export function dashboardSelection(query:CmsAdminQuery):DashboardContentMode {
 if(!query||typeof query!=='object'||Array.isArray(query)||![Object.prototype,null].includes(Object.getPrototypeOf(query))||Reflect.ownKeys(query).some(k=>k!=='content'))throw invalid();
 const content=query.content;
 if(content===undefined)return 'modified';
 if(content!=='published'&&content!=='modified')throw invalid();
 return content;
}
/** Decode strictly because URLSearchParams replaces malformed percent encoded UTF-8. */
export function dashboardSearchSelection(search:string):DashboardContentMode {
 if(typeof search!=='string'||search.length>200||search.includes('#'))throw invalid();
 const raw=search.startsWith('?')?search.slice(1):search,query:CmsAdminQuery=Object.create(null);
 if(raw==='')return 'modified';
 try {
  for(const part of raw.split('&')){
   const at=part.indexOf('='),key=decodeURIComponent((at<0?part:part.slice(0,at)).replace(/\+/g,' ')),value=decodeURIComponent((at<0?'':part.slice(at+1)).replace(/\+/g,' '));
   if(Object.hasOwn(query,key))throw invalid();query[key]=value;
  }
  return dashboardSelection(query);
 }catch{throw invalid();}
}
