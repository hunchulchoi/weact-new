import {ANIMAL_STATES,ANIMAL_PUBLIC_TABS,EMPTY_ANIMAL_FILTERS,type DomainAnimalFilters} from '@/contracts/domain-animals';

export type AnimalGridNavigation={filters:DomainAnimalFilters;id:string|null};
const axes={...ANIMAL_STATES,publicTab:ANIMAL_PUBLIC_TABS};
const keys=['q','offset',...Object.keys(axes),'id'];
const invalid=()=>new Error('Invalid animal grid navigation');
function object(value:unknown):value is Record<string,unknown>{
 return !!value&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
}
function exact(value:unknown,allowed:string[]):value is Record<string,unknown>{
 return object(value)&&Reflect.ownKeys(value).length===allowed.length&&Reflect.ownKeys(value).every(key=>typeof key==='string'&&allowed.includes(key));
}
/** Navigation uses existing domain UUIDs and state axes, never WordPress post IDs. */
export function parseAnimalGridQuery(query:Record<string,string|string[]|undefined>):AnimalGridNavigation{
 if(!object(query)||Reflect.ownKeys(query).some(key=>typeof key!=='string'||!keys.includes(key)))throw invalid();
 for(const value of Object.values(query))if(value!==undefined&&typeof value!=='string')throw invalid();
 const q=query.q??'',rawOffset=query.offset??'0',id=query.id??null;
 if(typeof q!=='string'||typeof rawOffset!=='string'||!(id===null||typeof id==='string'))throw invalid();
 if(!q.isWellFormed()||Array.from(q).length>120||new TextEncoder().encode(q).length>480||/[\u0000-\u001f\u007f]/.test(q))throw invalid();
 if(!/^(?:0|[1-9][0-9]{0,6})$/.test(rawOffset)||Number(rawOffset)>1000000||Number(rawOffset)%24!==0)throw invalid();
 if(id!==null&&!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id))throw invalid();
 const filters={...EMPTY_ANIMAL_FILTERS,q,offset:Number(rawOffset)};
 for(const key of Object.keys(axes) as (keyof typeof axes)[]){
  const value=query[key]??'';
  if(typeof value!=='string')throw invalid();
  if(value!==''&&!(axes[key] as readonly string[]).includes(value))throw invalid();
  (filters as Record<string,unknown>)[key]=value;
 }
 return {filters,id};
}
/** Strict percent decoding rejects duplicate keys and invalid UTF8 instead of replacing bytes. */
export function parseAnimalGridSearch(search:string):AnimalGridNavigation{
 if(typeof search!=='string'||search.includes('#')||search.startsWith('/')||/^[a-z][a-z0-9+.-]*:/i.test(search))throw invalid();
 const query:Record<string,string>=Object.create(null);
 try{for(const part of (search.startsWith('?')?search.slice(1):search).split('&')){
  if(!part)continue;
  const equal=part.indexOf('='),key=decodeURIComponent((equal<0?part:part.slice(0,equal)).replace(/\+/g,' ')),value=decodeURIComponent((equal<0?'':part.slice(equal+1)).replace(/\+/g,' '));
  if(Object.hasOwn(query,key))throw invalid();query[key]=value;
 }}catch{throw invalid();}
 return parseAnimalGridQuery(query);
}
export function animalGridUrl(state:AnimalGridNavigation):string{
 if(!exact(state,['filters','id'])||!exact(state.filters,keys.filter(key=>key!=='id'))||!Number.isSafeInteger(state.filters.offset)||!(state.id===null||typeof state.id==='string'))throw invalid();
 const filters=state.filters;
 if(Object.entries(filters).some(([key,value])=>key!=='offset'&&typeof value!=='string'))throw invalid();
 const parsed=parseAnimalGridQuery({...filters,offset:String(filters.offset),id:state.id??undefined} as Record<string,string|undefined>);
 const params=new URLSearchParams();
 if(parsed.id!==null)params.set('id',parsed.id);
 for(const [key,value] of Object.entries(parsed.filters))if(value!==''&&value!==0)params.set(key,String(value));
 return '/admin/animals'+(params.size?'?'+params.toString():'');
}
