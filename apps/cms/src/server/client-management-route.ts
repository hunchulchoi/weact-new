import 'server-only';
import {ClientAccountsSource} from './client-accounts-source';
import {ClientPermissionsSource} from './client-permissions-source';
import {CmsSourceError} from './wordpress-source';
import {selectSourceCookie} from './source-session';
import {loadConfig} from './config';
const privateHeaders={'Cache-Control':'private, no-store',Vary:'Cookie','X-Content-Type-Options':'nosniff'};
export function clientManagementMethodNotAllowed(request:Request):Response{
 return new Response(request.method==='HEAD'?null:JSON.stringify({error:{code:'INVALID_REQUEST',message:'GET 요청만 지원합니다.'}}),{status:405,headers:{...privateHeaders,Allow:'GET','Content-Type':'application/json'}});
}
export async function clientManagementRequest(request:Request,mode:'accounts'|'permissions'):Promise<Response>{
 if(request.method!=='GET')return clientManagementMethodNotAllowed(request);
 try{
  const cookie=selectSourceCookie(request.headers.get('Cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const url=new URL(request.url);if(url.pathname!=='/api/cms/client-'+mode||url.search||url.hash)throw new CmsSourceError('INVALID_REQUEST',400);
  request.signal.throwIfAborted();const config=loadConfig(),Source=mode==='accounts'?ClientAccountsSource:ClientPermissionsSource;
  const page=await new Source(config.sourceOrigin).load(cookie,request.signal);request.signal.throwIfAborted();
  return Response.json(page,{headers:privateHeaders});
 }catch(error){const safe=error instanceof CmsSourceError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:privateHeaders});}
}
