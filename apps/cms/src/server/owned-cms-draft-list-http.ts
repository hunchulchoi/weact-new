import {CmsDraftServiceError} from '../application/cms-draft-service';
import {CmsSessionError} from '../application/cms-session-resolver';
import {OWNED_DRAFT_RESOURCES,type OwnedCmsDraftList,type OwnedDraftResource} from '../contracts/owned-cms-draft';
import {OWNED_CMS_DRAFT_COOKIE} from './owned-cms-draft-mutation-http';
import {ownedCmsRequestUrl} from './owned-cms-origin';

const HEADERS={'Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
type List=(token:string,limit:number)=>Promise<unknown>;
function response(status:number,code:string,extra:HeadersInit={}):Response{return Response.json({error:{code}},{status,headers:{...HEADERS,...extra}});}
function cookie(request:Request):string|null{
 const raw=request.headers.get('cookie');if(!raw)return null;const values:string[]=[];
 for(const part of raw.split(';')){const at=part.indexOf('=');if(at>=0&&part.slice(0,at).trim()===OWNED_CMS_DRAFT_COOKIE)values.push(part.slice(at+1).trim());}
 return values.length===1&&/^[a-f0-9]{64}$/.test(values[0]!)?values[0]!:null;
}
function safeList(value:unknown,limit:number):OwnedCmsDraftList|null{
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype||Reflect.ownKeys(value).length!==2)return null;
 const row=value as Record<string,unknown>;
 if(!Array.isArray(row.items)||row.items.length>limit||typeof row.hasMore!=='boolean')return null;
 const items=[] as OwnedCmsDraftList['items'];const ids=new Set<string>();
 for(const candidate of row.items){
  if(!candidate||typeof candidate!=='object'||Array.isArray(candidate)||Object.getPrototypeOf(candidate)!==Object.prototype||Reflect.ownKeys(candidate).length!==6)return null;
  const item=candidate as Record<string,unknown>;
  const version=typeof item.version==='number'?item.version:typeof item.version==='string'&&/^[1-9][0-9]*$/.test(item.version)?Number(item.version):NaN;
  if(typeof item.id!=='string'||!UUID.test(item.id)||ids.has(item.id)||typeof item.resource!=='string'||!OWNED_DRAFT_RESOURCES.includes(item.resource as OwnedDraftResource)||
   !Number.isSafeInteger(version)||version<1||typeof item.title!=='string'||!item.title.isWellFormed()||!item.title.trim()||[...item.title].length>300||Buffer.byteLength(item.title)>1200||
   typeof item.updatedAt!=='string'||!/^(?!0000)\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(item.updatedAt)||!Number.isFinite(Date.parse(item.updatedAt))||new Date(item.updatedAt).toISOString().replace('.000Z','Z')!==item.updatedAt||
   !['draft','published','revoked','scheduled'].includes(item.status as string))return null;
  ids.add(item.id);items.push({id:item.id,resource:item.resource as OwnedDraftResource,version,title:item.title,updatedAt:item.updatedAt,status:item.status as OwnedCmsDraftList['items'][number]['status']});
 }
 return {items,hasMore:row.hasMore};
}
export function createOwnedCmsDraftListHandler(options:{publicOrigin:string;list:List}){
 const origin=new URL(options.publicOrigin);if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw new Error('Invalid CMS public origin');
 return async function handle(request:Request):Promise<Response>{
  if(request.method!=='GET')return response(405,'METHOD_NOT_ALLOWED',{Allow:'GET'});
  const url=ownedCmsRequestUrl(request,origin.origin);
  if(!url||url.pathname!=='/api/cms/owned-drafts'||url.hash||url.searchParams.size>1||
   url.searchParams.has('limit')&&url.searchParams.getAll('limit').length!==1||[...url.searchParams.keys()].some(key=>key!=='limit'))return response(400,'INVALID_REQUEST');
  let limit=50;
  if(url.searchParams.has('limit')){const raw=url.searchParams.get('limit')!;if(!/^[1-9][0-9]*$/.test(raw)||Number(raw)>50)return response(400,'INVALID_REQUEST');limit=Number(raw);}
  const requestOrigin=request.headers.get('origin');
  if(requestOrigin!==null&&requestOrigin!==origin.origin||request.headers.get('sec-fetch-site')==='cross-site')return response(403,'ORIGIN_FORBIDDEN');
  const token=cookie(request);if(!token)return response(401,'AUTH_REQUIRED');
  try{
   const result=safeList(await options.list(token,limit),limit);if(!result)return response(503,'SOURCE_UNAVAILABLE');
   return Response.json(result,{status:200,headers:HEADERS});
  }catch(error){
   if(error instanceof CmsSessionError)return response(error.status,error.code);
   if(error instanceof CmsDraftServiceError)return response(error.status,error.code);
   return response(503,'SOURCE_UNAVAILABLE');
  }
 };
}
