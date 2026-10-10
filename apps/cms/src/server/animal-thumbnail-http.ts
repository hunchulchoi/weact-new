import 'server-only';
import {AnimalThumbnailSource,animalThumbnailOwnersJson} from './animal-thumbnail-source';
import {selectSourceCookie} from './source-session';
import {loadConfig} from './config';
import {CmsSourceError} from './wordpress-source';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
export function animalThumbnailMethodNotAllowed():Response{return Response.json({error:{code:'METHOD_NOT_ALLOWED',message:'지원하지 않는 요청입니다.'}},{status:405,headers:{...headers,Allow:'GET'}});}
export async function animalThumbnailRequest(request:Request):Promise<Response>{
 if(request.method!=='GET')return animalThumbnailMethodNotAllowed();
 try{
  const cookie=selectSourceCookie(request.headers.get('cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const url=new URL(request.url);
  // URLSearchParams substitutes malformed UTF-8 and tolerates broken percent escapes.
  // Validate the original query before its decoded values become authoritative.
  try{decodeURIComponent(url.search.slice(1).replace(/\+/g,' '));}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
  if(url.pathname!=='/api/cms/animals/thumbnails'||url.searchParams.size!==1||!url.searchParams.has('owners'))throw new CmsSourceError('INVALID_REQUEST',400);
  const owners=animalThumbnailOwnersJson(url.searchParams.get('owners'));
  const source=new AnimalThumbnailSource(loadConfig().sourceOrigin);
  return Response.json(await source.read(cookie,owners),{headers});
 }catch(error){const safe=error instanceof CmsSourceError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers});}
}
