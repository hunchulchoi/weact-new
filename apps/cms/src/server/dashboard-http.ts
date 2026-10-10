import 'server-only';
import {CmsDashboardSource} from './dashboard-source';
import {CmsSourceError} from './wordpress-source';
import {selectSourceCookie} from './source-session';
import {loadConfig} from './config';
import {dashboardSearchSelection} from './dashboard-selection';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
export function dashboardMethodNotAllowed(request?:Request):Response{return new Response(request?.method==='HEAD'?null:JSON.stringify({error:{code:'INVALID_REQUEST',message:'GET 요청만 지원합니다.'}}),{status:405,headers:{...headers,Allow:'GET','Content-Type':'application/json'}});}
export async function dashboardRequest(request:Request):Promise<Response>{
 if(request.method!=='GET')return dashboardMethodNotAllowed(request);
 try{
  const cookie=selectSourceCookie(request.headers.get('Cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const url=new URL(request.url);if(url.pathname!=='/api/cms/dashboard'||url.hash)throw new CmsSourceError('INVALID_REQUEST',400);
  const mode=dashboardSearchSelection(url.search);
  const result=await new CmsDashboardSource(loadConfig().sourceOrigin).load(cookie,mode);return Response.json(result,{headers});
 }catch(error){const safe=error instanceof CmsSourceError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers});}
}
