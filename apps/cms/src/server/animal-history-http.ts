import 'server-only';
import {AnimalSource} from './animal-source';
import {animalId,animalVersion} from './animal-value';
import {animalMethodNotAllowed} from './animal-http';
import {selectSourceCookie} from './source-session';
import {loadConfig} from './config';
import {CmsSourceError} from './wordpress-source';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
export async function animalHistoryRequest(request:Request):Promise<Response>{
 if(request.method!=='GET')return animalMethodNotAllowed();
 try{
  const cookie=selectSourceCookie(request.headers.get('cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const url=new URL(request.url),match=/^\/api\/cms\/animals\/([^/]+)\/history$/.exec(url.pathname);
  const query=Array.from(url.searchParams.entries());
  if(!match||!animalId(match[1])||query.length!==1||query[0]![0]!=='version'||!/^[1-9][0-9]{0,15}$/.test(query[0]![1]))throw new CmsSourceError('INVALID_REQUEST',400);
  const version=Number(query[0]![1]);if(!animalVersion(version))throw new CmsSourceError('INVALID_REQUEST',400);
  const source=new AnimalSource(loadConfig().sourceOrigin),{session}=await source.authenticate(cookie);
  const result=await source.history(session,match[1],version);
  return Response.json(result,{headers});
 }catch(error){const safe=error instanceof CmsSourceError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers});}
}
