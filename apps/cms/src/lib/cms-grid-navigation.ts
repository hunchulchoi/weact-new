import {DEFAULT_CMS_FILTERS,type CmsGridNavigation} from '@/contracts/cms-grid-navigation';
import type {CmsFilters} from '@/contracts/cms';
const KEYS=['resource','id','q','status','sort','page'];
const STATUSES=['all','publish','draft','private','pending','future','trash','archived','hidden'];
const SORTS=['modified_desc','modified_asc','published_desc','title_asc','title_desc'];
const invalid=()=>new Error('Invalid CMS grid navigation');
function object(value:unknown):value is Record<string,unknown>{return !!value&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);}
function exactObject(value:unknown,keys:string[]):value is Record<string,unknown>{return object(value)&&Reflect.ownKeys(value).length===keys.length&&Reflect.ownKeys(value).every(key=>typeof key==='string'&&keys.includes(key));}
function resourceValue(value:unknown):value is string{return typeof value==='string'&&value.length<=100&&/^[a-z][a-z._]*$/.test(value);}
function queryValue(value:unknown):value is string{return typeof value==='string'&&value.isWellFormed()&&!/[\u0000-\u001f\u007f]/.test(value)&&new TextEncoder().encode(value).length<=400;}
/** Only current allowed resource identifiers may be restored from browser/SSR query state. */
export function parseCmsGridQuery(query:Record<string,string|string[]|undefined>,resourceIds:readonly string[]):CmsGridNavigation{
 if(!object(query)||Reflect.ownKeys(query).some(key=>typeof key!=='string'||!KEYS.includes(key))||!Array.isArray(resourceIds))throw invalid();
 for(const value of Object.values(query))if(value!==undefined&&typeof value!=='string')throw invalid();
 const resource=query.resource??null,id=query.id??null,q=query.q??DEFAULT_CMS_FILTERS.q,status=query.status??DEFAULT_CMS_FILTERS.status,sort=query.sort??DEFAULT_CMS_FILTERS.sort;
 if(resource!==null&&(!resourceValue(resource)||!resourceIds.includes(resource)))throw invalid();
 if(id!==null&&(resource===null||typeof id!=='string'||!( /^wp:[1-9][0-9]{0,15}$/.test(id)&&Number.isSafeInteger(Number(id.slice(3))) || /^legacy:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))))throw invalid();
 if(!queryValue(q)||typeof status!=='string'||!STATUSES.includes(status)||typeof sort!=='string'||!SORTS.includes(sort))throw invalid();
 const rawPage=query.page??'1';if(typeof rawPage!=='string'||!/^[1-9][0-9]{0,5}$/.test(rawPage)||Number(rawPage)>100000)throw invalid();
 return {resource:resource as string|null,id:id as string|null,filters:{q,status:status as CmsFilters['status'],sort:sort as CmsFilters['sort']},page:Number(rawPage)};
}
/** Decode percent escapes strictly; URLSearchParams alone replaces invalid UTF8 silently. */
export function parseCmsGridSearch(search:string,resourceIds:readonly string[]):CmsGridNavigation{
 if(typeof search!=='string'||search.includes('#')||search.startsWith('/')||/^[a-z][a-z0-9+.-]*:/i.test(search))throw invalid();
 const body=search.startsWith('?')?search.slice(1):search,query:Record<string,string>=Object.create(null);
 try{for(const part of body.split('&')){
  if(part==='')continue;const equal=part.indexOf('='),key=decodeURIComponent((equal<0?part:part.slice(0,equal)).replace(/\+/g,' ')),value=decodeURIComponent((equal<0?'':part.slice(equal+1)).replace(/\+/g,' '));
  if(Object.hasOwn(query,key))throw invalid();query[key]=value;
 }}catch{throw invalid();}
 return parseCmsGridQuery(query,resourceIds);
}
/** Generate a local URL from state only; rows, permissions and credentials are never serialized. */
export function cmsGridUrl(state:CmsGridNavigation):string{
 if(!exactObject(state,['resource','id','filters','page'])||!exactObject(state.filters,['q','status','sort'])||typeof state.filters.q!=='string'||typeof state.filters.status!=='string'||typeof state.filters.sort!=='string'||!(state.resource===null||resourceValue(state.resource))||!(state.id===null||typeof state.id==='string')||!Number.isSafeInteger(state.page)||state.page<1||state.page>100000)throw invalid();
 const validated=parseCmsGridQuery({resource:state.resource??undefined,id:state.id??undefined,q:state.filters.q,status:state.filters.status,sort:state.filters.sort,page:String(state.page)},state.resource===null?[]:[state.resource]);
 const params=new URLSearchParams();if(validated.resource!==null)params.set('resource',validated.resource);if(validated.id!==null)params.set('id',validated.id);
 if(validated.filters.q!=='')params.set('q',validated.filters.q);if(validated.filters.status!=='all')params.set('status',validated.filters.status);if(validated.filters.sort!=='modified_desc')params.set('sort',validated.filters.sort);if(validated.page!==1)params.set('page',String(validated.page));
 return '/admin'+(params.size?'?'+params.toString():'');
}
