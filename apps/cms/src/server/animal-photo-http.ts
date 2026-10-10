import 'server-only';
import {AnimalPhotoSource} from './animal-photo-source';
import {animalId,animalVersion} from './animal-value';
import {animalPhotoIdentity} from './animal-photo-value';
import {animalMethodNotAllowed} from './animal-http';
import {selectSourceCookie} from './source-session';
import {loadConfig} from './config';
import {CmsSourceError} from './wordpress-source';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
function positive(value:unknown):number{if(typeof value!=='string'||!/^[1-9][0-9]{0,15}$/.test(value)||!animalVersion(Number(value)))throw new CmsSourceError('INVALID_REQUEST',400);return Number(value);}
export async function animalPhotoRequest(request:Request):Promise<Response>{
 if(request.method!=='GET')return animalMethodNotAllowed();
 try{
  const cookie=selectSourceCookie(request.headers.get('cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const url=new URL(request.url),match=/^\/api\/cms\/animals\/([^/]+)\/photos(?:\/([^/]+))?$/.exec(url.pathname);
  if(!match||!animalId(match[1]))throw new CmsSourceError('INVALID_REQUEST',400);
  const fields=match[2]?['version','assetVersion','variant','sha']:['version'];const query:Record<string,string>={};
  for(const [key,value] of url.searchParams){if(!fields.includes(key)||Object.hasOwn(query,key))throw new CmsSourceError('INVALID_REQUEST',400);query[key]=value;}
  if(Object.keys(query).length!==fields.length)throw new CmsSourceError('INVALID_REQUEST',400);
  const version=positive(query.version);let identity;
  if(match[2])try{identity=animalPhotoIdentity(match[1],version,match[2],positive(query.assetVersion),query.variant,query.sha);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
  const source=new AnimalPhotoSource(loadConfig().sourceOrigin),{session}=await source.authenticate(cookie);
  if(!identity)return Response.json(await source.list(session,match[1],version),{headers});
  const result=await source.bytes(session,identity.id,identity.version,identity.assetId,identity.assetVersion,identity.variant,identity.sha);
  return new Response(Uint8Array.from(result.bytes).buffer,{headers:{...headers,'Content-Type':'image/webp','Content-Length':String(result.bytes.length)}});
 }catch(error){const safe=error instanceof CmsSourceError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers});}
}
