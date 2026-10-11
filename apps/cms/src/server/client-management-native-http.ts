import 'server-only';
import {CmsSessionError} from '@/application/cms-session-resolver';
import type {OwnedSessionProof} from '@/contracts/owned-cms-session';
import {ClientManagementRepositoryError} from '@/infrastructure/postgres-client-management-repository';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';
import {ownedCmsPublicOrigin} from './owned-cms-origin';

const HEADERS={'Cache-Control':'private, no-store','Pragma':'no-cache',Vary:'Cookie','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
type Mode='accounts'|'permissions';
type Resolve=(token:string)=>Promise<OwnedSessionProof>;
type Read=(mode:Mode,actorId:string)=>Promise<unknown>;
function response(status:number,code:string,extra:HeadersInit={}):Response{return Response.json({error:{code}},{status,headers:{...HEADERS,...extra}});}
export function createClientManagementNativeHandler(options:{publicOrigin:string;resolve:Resolve;read:Read}){
 const origin=ownedCmsPublicOrigin(options.publicOrigin);
 return async(request:Request,mode:Mode):Promise<Response>=>{
  if(request.method!=='GET')return response(405,'METHOD_NOT_ALLOWED',{Allow:'GET'});
  try{
   const url=new URL(request.url),expectedPath='/api/cms/client-'+mode;
   if(url.origin!==origin||url.pathname!==expectedPath||url.search||url.hash)return response(400,'INVALID_REQUEST');
   if(request.headers.get('origin')!==origin||request.headers.get('sec-fetch-site')==='cross-site')return response(403,'ORIGIN_FORBIDDEN');
   const token=readOwnedCmsSessionToken(request);if(!token)return response(401,'AUTH_REQUIRED');
   const proof=await options.resolve(token),page=await options.read(mode,proof.actorId);
   return Response.json(page,{status:200,headers:HEADERS});
  }catch(error){
   if(error instanceof CmsSessionError)return response(error.status,error.code);
   if(error instanceof ClientManagementRepositoryError)return response(error.code==='FORBIDDEN'?403:503,error.code);
   return response(503,'SOURCE_UNAVAILABLE');
  }
 };
}
