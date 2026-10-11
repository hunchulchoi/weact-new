import 'server-only';
import { loadConfig } from './config';
import { CmsSourceError, WordPressSource } from './wordpress-source';
import {CmsSessionError} from '../application/cms-session-resolver';
import {readOwnedCmsSessionToken} from './owned-cms-session-http';
import {ownedCmsSessionRuntime} from './owned-cms-session-runtime';
import {cmsPostgresRuntime} from './cms-postgres-runtime';
import type { CmsFilters } from '@/contracts/cms';
import {readCmsRequestBody} from './cms-request-body';
const HEADERS = { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff' };
function integer(value: string | null, fallback: number) {
  if (value === null) return fallback;
  if (!/^[1-9][0-9]*$/.test(value)) throw new CmsSourceError('INVALID_REQUEST', 400);
  return Number(value);
}
function queryParams(url: URL, allowed: string[]): URLSearchParams {
  const seen = new Set<string>();
  for (const [key] of url.searchParams) {
    if (!allowed.includes(key) || seen.has(key)) throw new CmsSourceError('INVALID_REQUEST', 400);
    seen.add(key);
  }
  return url.searchParams;
}
async function legacyCatalogRead(request:Request,url:URL):Promise<Response>{
 try{
  const token=readOwnedCmsSessionToken(request);if(!token)throw new CmsSourceError('AUTH_REQUIRED',401);
  const proof=await ownedCmsSessionRuntime.resolve(token),reader=cmsPostgresRuntime().legacyCmsReads;
  let data:unknown;
  switch(url.pathname){
   case '/api/cms/workspace':queryParams(url,[]);data=await reader.workspace(proof.actorId);break;
   case '/api/cms/items':{
    const p=queryParams(url,['resource','page','perPage','q','status','sort']);
    data=await reader.items(proof.actorId,{resource:p.get('resource')??'',page:integer(p.get('page'),1),perPage:integer(p.get('perPage'),20),q:p.get('q')??'',status:(p.get('status')??'all') as CmsFilters['status'],sort:(p.get('sort')??'modified_desc') as CmsFilters['sort']});break;
   }
   case '/api/cms/detail':{
    const p=queryParams(url,['resource','id']);data=await reader.detail(proof.actorId,p.get('resource')??'',p.get('id')??'');break;
   }
   default:throw new CmsSourceError('NOT_FOUND',404);
  }
  return Response.json(data,{headers:HEADERS});
 }catch(error){
  const safe=error instanceof CmsSourceError?error:error instanceof CmsSessionError?new CmsSourceError(error.code,error.status):new CmsSourceError('SOURCE_UNAVAILABLE',503);
  return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers:HEADERS});
 }
}
export async function cmsRequest(request: Request, mutation = false): Promise<Response> {
  try {
    const url = new URL(request.url);
    if(!mutation&&request.method==='GET'&&['/api/cms/workspace','/api/cms/items','/api/cms/detail'].includes(url.pathname))return legacyCatalogRead(request,url);
    // Fail anonymous requests without consulting config or the upstream.
    if (!request.headers.get('Cookie')) throw new CmsSourceError('AUTH_REQUIRED', 401);
    const config = loadConfig();
    if (mutation && (request.headers.get('Origin') !== config.publicOrigin)) throw new CmsSourceError('FORBIDDEN',403);
    const source = new WordPressSource(config.sourceOrigin);
    const session = await source.authenticate(request.headers.get('Cookie'));
    if (mutation) {
      const pilot=['/api/cms/save','/api/cms/create'].includes(url.pathname) && source.allowsDraftPilot(session);
      const ordinary=config.contentWriteScope==='cms' && url.pathname==='/api/cms/save';
      if (!config.writesEnabled && !pilot && !ordinary) throw new CmsSourceError('WRITE_DISABLED',503);
      queryParams(url, []);
      if (!['/api/cms/save','/api/cms/create','/api/cms/restore','/api/cms/trash','/api/cms/untrash','/api/cms/visibility'].includes(url.pathname) || request.method !== 'POST') throw new CmsSourceError('NOT_FOUND',404);
      if (!/^application\/json(?:;|$)/i.test(request.headers.get('Content-Type') ?? '')) throw new CmsSourceError('INVALID_REQUEST',400);
      const input=await readCmsRequestBody(request);
      const mutations={create:()=>source.create(input,session),restore:()=>source.restore(input,session),trash:()=>source.trash(input,session),untrash:()=>source.untrash(input,session),visibility:()=>source.visibility(input,session),save:()=>source.save(input,session)};
      const name=url.pathname.slice('/api/cms/'.length) as keyof typeof mutations;
      return Response.json(await mutations[name](),{headers:HEADERS});
    }
    let data: unknown;
    switch (url.pathname) {
      case '/api/cms/workspace':
        queryParams(url, []); data = await source.workspace(session); break;
      case '/api/cms/items': {
        const p = queryParams(url, ['resource','page','perPage','q','status','sort']);
        data = await source.items(session, { resource: p.get('resource') ?? '', page: integer(p.get('page'),1), perPage: integer(p.get('perPage'),20),
          q: p.get('q') ?? '', status: (p.get('status') ?? 'all') as CmsFilters['status'], sort: (p.get('sort') ?? 'modified_desc') as CmsFilters['sort'] }); break;
      }
      case '/api/cms/revisions': {
        const p = queryParams(url, ['resource','id']); data = await source.revisions(session,p.get('resource') ?? '',p.get('id') ?? ''); break;
      }
      case '/api/cms/revision': {
        const p=queryParams(url,['resource','id','revisionId']);
        data=await source.revision(session,p.get('resource')??'',p.get('id')??'',integer(p.get('revisionId'),0));break;
      }
      case '/api/cms/detail': {
        const p = queryParams(url, ['resource','id']); data = await source.detail(session,p.get('resource') ?? '',p.get('id') ?? ''); break;
      }
      default: throw new CmsSourceError('NOT_FOUND',404);
    }
    return Response.json(data,{headers: HEADERS});
  } catch (error) {
    const safe = error instanceof CmsSourceError ? error : new CmsSourceError('SOURCE_UNAVAILABLE',503);
    return Response.json({error:{code:safe.code,message:safe.message}},{status:safe.status,headers: HEADERS});
  }
}
