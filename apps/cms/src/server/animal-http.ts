import 'server-only';
import {AnimalSource} from './animal-source';
import {animalId,animalFilters} from './animal-value';
import {selectSourceCookie} from './source-session';
import {loadConfig} from './config';
import {CmsSourceError} from './wordpress-source';
import {EMPTY_ANIMAL_FILTERS,type DomainAnimalFilters} from '@/contracts/domain-animals';
const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'};
export function animalMethodNotAllowed(_request?:Request):Response{return Response.json({error:{code:'INVALID_REQUEST',message:'GET 요청만 지원합니다.'}},{status:405,headers:{...headers,Allow:'GET'}});}
export async function animalRequest(request:Request):Promise<Response>{
 if(request.method!=='GET')return animalMethodNotAllowed();
 try{
  const cookie=selectSourceCookie(request.headers.get('cookie'));if(!cookie)throw new CmsSourceError('AUTH_REQUIRED',401);
  const url=new URL(request.url),base='/api/cms/animals';let filters:DomainAnimalFilters|undefined,id:string|undefined;
  if(url.pathname===base){
   const raw:Record<string,unknown>={...EMPTY_ANIMAL_FILTERS},seen=new Set<string>();
   for(const [key,value] of url.searchParams){if(!Object.hasOwn(raw,key)||seen.has(key))throw new CmsSourceError('INVALID_REQUEST',400);seen.add(key);if(key==='offset'){if(!/^(?:0|[1-9][0-9]*)$/.test(value))throw new CmsSourceError('INVALID_REQUEST',400);raw.offset=Number(value);}else raw[key]=value;}
   try{filters=animalFilters(raw);}catch{throw new CmsSourceError('INVALID_REQUEST',400);}
  }else{
   id=url.pathname.startsWith(base+'/')?url.pathname.slice(base.length+1):undefined;
   if(!animalId(id)||url.search)throw new CmsSourceError('INVALID_REQUEST',400);
  }
  const source=new AnimalSource(loadConfig().sourceOrigin),{session}=await source.authenticate(cookie);
  const result=filters?await source.list(session,filters):await source.detail(session,id!);
  return Response.json(result,{headers});
 }catch(error){const safe=error instanceof CmsSourceError?error:new CmsSourceError('SOURCE_UNAVAILABLE',503);return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers});}
}
