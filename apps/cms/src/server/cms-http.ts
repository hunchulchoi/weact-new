import 'server-only';
import { loadConfig } from './config';
import { CmsSourceError, WordPressSource } from './wordpress-source';
import type { CmsFilters } from '@/contracts/cms';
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
export async function cmsRequest(request: Request, mutation = false): Promise<Response> {
  try {
    // Fail anonymous requests without consulting config or the upstream.
    if (!request.headers.get('Cookie')) throw new CmsSourceError('AUTH_REQUIRED', 401);
    const source = new WordPressSource(loadConfig().sourceOrigin);
    const session = await source.authenticate(request.headers.get('Cookie'));
    const url = new URL(request.url);
    if (mutation) {
      const allowedOrigin = url.origin === 'https://weact-new.devfor.link' || process.env.NODE_ENV !== 'production'
        && /^http:\/\/(?:localhost|127\.0\.0\.1):1808[12]$/.test(url.origin);
      if (!allowedOrigin || request.headers.get('Origin') !== url.origin) throw new CmsSourceError('FORBIDDEN', 403);
      return await source.save(undefined);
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
