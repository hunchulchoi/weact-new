export type CmsNativeGridResource='popups'|'schedules'|'animal_drafts'|'story_drafts';
export type CmsNativeGridQuery={resource:CmsNativeGridResource;q:string;status:string;sort:string;page?:number;perPage?:number};
export const NATIVE_GRID_SORTS=['title_asc','title_desc','updated_asc','updated_desc','start_asc','start_desc'] as const;
export function cmsNativeGridQuery(params:URLSearchParams):CmsNativeGridQuery{
 if([...params.keys()].some(k=>!['resource','q','status','sort','page','perPage'].includes(k)||params.getAll(k).length!==1))throw new Error('Invalid grid query');
 const resource=params.get('resource'),q=params.get('q')??'',status=params.get('status')??'all',sort=params.get('sort')??(resource==='schedules'?'start_asc':'updated_desc');
 if(!['popups','schedules','animal_drafts','story_drafts'].includes(resource??'')||q.length>100||!q.isWellFormed()||/[\u0000-\u001f\u007f]/.test(q)||!NATIVE_GRID_SORTS.includes(sort as typeof NATIVE_GRID_SORTS[number]))throw new Error('Invalid grid query');
 const statuses=resource==='story_drafts'?['all','draft','published','revoked','scheduled']:resource==='animal_drafts'?['all','draft']:['all','draft','enabled','stopped'];
 if(!statuses.includes(status)||sort.startsWith('start_')&&!['popups','schedules'].includes(resource!))throw new Error('Invalid grid query');
 const numeric=(key:string,max:number)=>{const raw=params.get(key);if(raw===null)return undefined;if(!/^[1-9][0-9]*$/.test(raw)||Number(raw)>max)throw new Error('Invalid grid page');return Number(raw);};
 const page=numeric('page',100000),perPage=numeric('perPage',50);
 return {resource:resource as CmsNativeGridResource,q:q.trim(),status,sort,...(page===undefined?{}:{page}),...(perPage===undefined?{}:{perPage})};
}
export function cmsNativeGridRows<T extends {id:string;title?:string;name?:string;message?:string;description?:string;location?:string|null;publication?:string;status?:string;updatedAt:string;startsAt?:string|null}>(items:T[],query:CmsNativeGridQuery):T[]{
 const term=query.q.toLocaleLowerCase('ko-KR');const rows=items.filter(item=>(query.status==='all'||(item.publication??item.status??'draft')===query.status)&&(!term||[item.title,item.name,item.message,item.description,item.location].some(v=>v?.toLocaleLowerCase('ko-KR').includes(term))));
 const desc=query.sort.endsWith('_desc');return rows.sort((a,b)=>{let order=0;if(query.sort.startsWith('title_'))order=(a.title??a.name??'').localeCompare(b.title??b.name??'','ko');else if(query.sort.startsWith('start_')){if(a.startsAt==null||b.startsAt==null)return a.startsAt==null?(b.startsAt==null?a.id.localeCompare(b.id):1):-1;order=a.startsAt.localeCompare(b.startsAt);}else order=a.updatedAt.localeCompare(b.updatedAt);return (desc?-order:order)||a.id.localeCompare(b.id);});
}

export function cmsNativeGridParams(query:CmsNativeGridQuery):URLSearchParams{return new URLSearchParams(Object.entries(query).filter(([,v])=>v!==undefined).map(([k,v])=>[k,String(v)]));}
