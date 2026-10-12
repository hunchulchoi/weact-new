import 'server-only';
import {cmsNativeGridQuery,cmsNativeGridRows} from '@/lib/cms-native-grid-query';
import {ownedCmsRequestUrl} from './owned-cms-origin';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';
import {ownedCmsSessionRuntime} from './owned-cms-session-runtime';
import {ownedCmsPopupRuntime} from './owned-cms-popup-runtime';
import {ownedCmsScheduleRuntime} from './owned-cms-schedule-runtime';
import {ownedCmsAnimalRuntime} from './owned-cms-animal-runtime';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
const error=(status:number,code:string)=>Response.json({error:{code}},{status,headers});
export async function nativeGridRequest(request:Request){
 if(request.method!=='GET')return error(405,'METHOD_NOT_ALLOWED');
 try{
  const origin=process.env.WEACT_CMS_PUBLIC_ORIGIN;if(!origin)return error(503,'SOURCE_UNAVAILABLE');const url=ownedCmsRequestUrl(request,origin);if(!url||url.pathname!=='/api/cms/grid'||url.hash)return error(400,'INVALID_REQUEST');
  if(request.headers.get('sec-fetch-site')==='cross-site'||request.headers.get('origin')!==null&&request.headers.get('origin')!==origin)return error(403,'ORIGIN_FORBIDDEN');
  let query;try{query=cmsNativeGridQuery(url.searchParams);}catch{return error(400,'INVALID_REQUEST');}
  const token=readOwnedCmsSessionToken(request);if(!token)return error(401,'AUTH_REQUIRED');const proof=await ownedCmsSessionRuntime.resolve(token);
  let items:unknown[],total=0;const page=query.page??1,perPage=query.perPage??20,offset=(page-1)*perPage;
  if(query.resource==='popups')items=cmsNativeGridRows((await ownedCmsPopupRuntime.list(token)).items,query);
  else if(query.resource==='schedules')items=cmsNativeGridRows((await ownedCmsScheduleRuntime.list(token)).items,query);
  else if(query.resource==='animal_drafts')items=cmsNativeGridRows((await ownedCmsAnimalRuntime.list(token)).items,query);
  else {const result=await cmsPostgresRuntime().ownedDraftList.listGrid(proof.actorId,query);items=result.items;total=result.total;}
  if(query.resource!=='story_drafts'){total=items.length;items=items.slice(offset,offset+perPage);}
  const current=await ownedCmsSessionRuntime.resolve(token);if(current.identityVersion!==proof.identityVersion)return error(401,'AUTH_REQUIRED');
  return Response.json({items,total,page,perPage,hasMore:offset+items.length<total},{headers});
 }catch(e){if(e&&typeof e==='object'&&'status' in e&&'code' in e&&[400,401,403,409].includes(Number(e.status)))return error(Number(e.status),String(e.code));return error(503,'SOURCE_UNAVAILABLE');}
}
