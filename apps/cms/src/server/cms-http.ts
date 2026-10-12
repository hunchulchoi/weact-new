import { CmsSessionError } from '../application/cms-session-resolver';
import type { CmsFilters } from '@/contracts/cms';
import { readOwnedCmsSessionToken } from './owned-cms-session-http';
import { ownedCmsSessionRuntime } from './owned-cms-session-runtime';
import { cmsPostgresRuntime } from './cms-postgres-runtime';
import { retiredLegacyCmsMutation } from './legacy-cms-retirement-http';

const HEADERS = { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Content-Type-Options': 'nosniff' };
type ErrorCode = 'AUTH_REQUIRED' | 'INVALID_REQUEST' | 'NOT_FOUND' | 'FORBIDDEN' | 'CONFLICT' | 'UNSUPPORTED_CONTENT' | 'SOURCE_UNAVAILABLE' | 'LEGACY_EDITOR_RETIRED';
const messages: Record<ErrorCode, string> = {
  AUTH_REQUIRED: '로그인이 필요합니다.',
  INVALID_REQUEST: '잘못된 요청입니다.',
  NOT_FOUND: '요청한 콘텐츠를 찾을 수 없습니다.',
  FORBIDDEN: '이 콘텐츠를 수정할 권한이 없습니다.',
  CONFLICT: '다른 변경 사항이 있어 저장하지 못했습니다. 새로고침 후 다시 시도해 주세요.',
  UNSUPPORTED_CONTENT: '현재 편집기에서 저장할 수 없는 콘텐츠입니다.',
  SOURCE_UNAVAILABLE: 'CMS 데이터를 불러오지 못했습니다.',
  LEGACY_EDITOR_RETIRED: '이전 편집 API는 종료되었습니다.',
};
function error(status: number, code: ErrorCode): Response {
  return Response.json({ error: { code, message: messages[code] } }, { status, headers: HEADERS });
}
function integer(value: string | null, fallback: number) {
  if (value === null) return fallback;
  if (!/^[1-9][0-9]*$/.test(value)) throw Object.assign(new Error('invalid'), { status: 400 });
  return Number(value);
}
function queryParams(url: URL, allowed: string[]): URLSearchParams {
  const seen = new Set<string>();
  for (const [key] of url.searchParams) {
    if (!allowed.includes(key) || seen.has(key)) throw Object.assign(new Error('invalid'), { status: 400 });
    seen.add(key);
  }
  return url.searchParams;
}

async function legacyCatalogRead(request: Request, url: URL): Promise<Response> {
  try {
    const token = readOwnedCmsSessionToken(request);
    if (!token) return error(401, 'AUTH_REQUIRED');
    const proof = await ownedCmsSessionRuntime.resolve(token);
    const reader = cmsPostgresRuntime().legacyCmsReads;
    let data: unknown;
    switch (url.pathname) {
      case '/api/cms/workspace':
        queryParams(url, []);
        data = await reader.workspace(proof.actorId);
        break;
      case '/api/cms/items': {
        const p = queryParams(url, ['resource', 'page', 'perPage', 'q', 'status', 'sort']);
        data = await reader.items(proof.actorId, {
          resource: p.get('resource') ?? '',
          page: integer(p.get('page'), 1),
          perPage: integer(p.get('perPage'), 20),
          q: p.get('q') ?? '',
          status: (p.get('status') ?? 'all') as CmsFilters['status'],
          sort: (p.get('sort') ?? 'published_desc') as CmsFilters['sort'],
        });
        break;
      }
      case '/api/cms/detail': {
        const p = queryParams(url, ['resource', 'id']);
        data = await reader.detail(proof.actorId, p.get('resource') ?? '', p.get('id') ?? '');
        break;
      }
      default:
        return error(404, 'NOT_FOUND');
    }
    return Response.json(data, { headers: HEADERS });
  } catch (cause) {
    if (cause instanceof CmsSessionError) return error(cause.status, cause.code === 'AUTH_REQUIRED' ? 'AUTH_REQUIRED' : 'SOURCE_UNAVAILABLE');
    if (cause instanceof Error && 'status' in cause && cause.status === 400) return error(400, 'INVALID_REQUEST');
    return error(503, 'SOURCE_UNAVAILABLE');
  }
}

/** Legacy reads use PostgreSQL; old generic editor writes are retired and never forwarded upstream. */
export async function cmsRequest(request: Request, mutation = false): Promise<Response> {
  const url = new URL(request.url);
  if (mutation) return request.method==='POST'&&url.pathname==='/api/cms/save'?retiredLegacyCmsMutation(request):error(410, 'LEGACY_EDITOR_RETIRED');
  if (['/api/cms/workspace', '/api/cms/items', '/api/cms/detail'].includes(url.pathname)) return legacyCatalogRead(request, url);
  return error(404, 'NOT_FOUND');
}
