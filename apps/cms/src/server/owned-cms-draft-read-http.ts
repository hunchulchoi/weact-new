import {CmsDraftServiceError} from '../application/cms-draft-service';
import {CmsSessionError} from '../application/cms-session-resolver';
import {OWNED_DRAFT_RESOURCES,type OwnedDraftResource,type OwnedCmsDraft} from '../contracts/owned-cms-draft';
import {OWNED_CMS_DRAFT_COOKIE} from './owned-cms-draft-mutation-http';
import {ownedCmsRequestUrl} from './owned-cms-origin';

const HEADERS={'Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
type Read=(id:string,resource:OwnedDraftResource,token:string)=>Promise<unknown>;
function failure(status:number,code:string,extra:HeadersInit={}):Response{return Response.json({error:{code}},{status,headers:{...HEADERS,...extra}});}
function cookie(request:Request):string|null{
 const raw=request.headers.get('cookie');if(!raw)return null;const values:string[]=[];
 for(const part of raw.split(';')){const at=part.indexOf('=');if(at>=0&&part.slice(0,at).trim()===OWNED_CMS_DRAFT_COOKIE)values.push(part.slice(at+1).trim());}
 return values.length===1&&/^[a-f0-9]{64}$/.test(values[0]!)?values[0]!:null;
}
function safeDraft(value:unknown,id:string,resource:OwnedDraftResource){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.getPrototypeOf(value)!==Object.prototype)return null;
 const row=value as OwnedCmsDraft;
 if(Reflect.ownKeys(row).length!==10||row.id!==id||row.source!=='next'||row.status!=='draft'||row.resource!==resource||!Number.isSafeInteger(row.version)||row.version<1||
  typeof row.title!=='string'||typeof row.body!=='string'||Buffer.byteLength(row.body)>2*1024*1024||!['createdAt','updatedAt'].every(key=>typeof row[key as keyof OwnedCmsDraft]==='string'&&Number.isFinite(Date.parse(row[key as keyof OwnedCmsDraft] as string))))return null;
 return {id,resource,version:row.version,title:row.title,body:row.body,createdAt:row.createdAt,updatedAt:row.updatedAt};
}
export function createOwnedCmsDraftReadHandler(options:{publicOrigin:string;read:Read}){
 const origin=new URL(options.publicOrigin);if(origin.protocol!=='https:'||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)throw new Error('Invalid CMS public origin');
 return async function handle(request:Request,id:string):Promise<Response>{
  if(request.method!=='GET')return failure(405,'METHOD_NOT_ALLOWED',{Allow:'GET'});
  const url=ownedCmsRequestUrl(request,origin.origin);if(!url)return failure(400,'INVALID_REQUEST');const resources=url.searchParams.getAll('resource');
  if(url.pathname!==`/api/cms/owned-drafts/${id}`||url.hash||[...url.searchParams.keys()].length!==1||resources.length!==1||!UUID.test(id)||!OWNED_DRAFT_RESOURCES.includes(resources[0] as OwnedDraftResource))return failure(400,'INVALID_REQUEST');
  const requestOrigin=request.headers.get('origin');
  if((requestOrigin!==null&&requestOrigin!==origin.origin)||request.headers.get('sec-fetch-site')==='cross-site')return failure(403,'ORIGIN_FORBIDDEN');
  const token=cookie(request);if(!token)return failure(401,'AUTH_REQUIRED');
  try{
   const result=await options.read(id,resources[0] as OwnedDraftResource,token);
   if(result===null)return failure(404,'NOT_FOUND');
   const safe=safeDraft(result,id,resources[0] as OwnedDraftResource);if(!safe)return failure(503,'SOURCE_UNAVAILABLE');
   return Response.json({draft:safe},{status:200,headers:HEADERS});
  }catch(error){
   if(error instanceof CmsSessionError)return failure(error.status,error.code);
   if(error instanceof CmsDraftServiceError)return failure(error.status,error.code);
   return failure(503,'SOURCE_UNAVAILABLE');
  }
 };
}
