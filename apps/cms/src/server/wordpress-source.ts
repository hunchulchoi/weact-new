import 'server-only';
import { loadConfig } from './config';
import { selectSourceCookie } from './source-session';
import { actorValue, record, resourceId, workspaceValue, pageValue, summaryValue, STATUSES, SORTS } from './source-contract';
import { prepareForEditor } from './content-compatibility';
import type { CmsFilters, EditorDocument } from '@/contracts/cms';

export class CmsSourceError extends Error {
  constructor(public code: 'SOURCE_UNAVAILABLE' | 'AUTH_REQUIRED' | 'WRITE_DISABLED' | 'FORBIDDEN' | 'NOT_FOUND' | 'INVALID_REQUEST', public status: number) {
    super(code === 'AUTH_REQUIRED' ? '로그인이 필요합니다.' : code === 'FORBIDDEN' ? '접근 권한이 없습니다.' : code === 'NOT_FOUND' ? '자료를 찾을 수 없습니다.' : code === 'INVALID_REQUEST' ? '요청 형식을 확인해 주세요.' : code === 'WRITE_DISABLED' ? '저장 연결을 준비 중입니다.' : '자료를 불러올 수 없습니다. 다시 시도해 주세요.');
    this.name = 'CmsSourceError';
  }
}
/** Supplied by the server auth adapter, never parsed from client JSON/query fields. */
export type ValidatedSourceSession = Readonly<{ actorId: number; cookie: string; restNonce: string; expiresAt: number }>;
type Fetcher = (input: string, init: RequestInit) => Promise<Response>;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
export class WordPressSource {
  private readonly origin: string;
  constructor(origin: string, private readonly fetcher: Fetcher = fetch) {
    this.origin = loadConfig({ ...process.env, WEACT_API_BASE_URL: origin }).sourceOrigin;
  }
  private async request(path: string, session?: ValidatedSourceSession, bootstrapCookie?: string): Promise<unknown> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (bootstrapCookie) headers.Cookie = bootstrapCookie;
    if (session) { headers.Cookie = session.cookie; headers['X-WP-Nonce'] = session.restNonce; }
    try {
      const response = await this.fetcher(this.origin + (bootstrapCookie ? '/wp-admin/admin-post.php?action=weact_cms_session' : '/wp-json/' + path), {
        method: 'GET', headers, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000),
      });
      if (session || bootstrapCookie) {
        const errors: Record<number, ConstructorParameters<typeof CmsSourceError>[0]> = { 400: 'INVALID_REQUEST', 401: 'AUTH_REQUIRED', 403: 'FORBIDDEN', 404: 'NOT_FOUND' };
        if (errors[response.status]) throw new CmsSourceError(errors[response.status]!, response.status);
      }
      if (!response.ok || !/^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? '')) throw new Error();
      const size = response.headers.get('content-length');
      if (size && (!/^\d+$/.test(size) || Number(size) > MAX_RESPONSE_BYTES)) throw new Error();
      const reader = response.body?.getReader(); if (!reader) throw new Error();
      const chunks: Uint8Array[] = []; let bytes = 0;
      try {
        while (true) {
          const result = await reader.read(); if (result.done) break;
          bytes += result.value.byteLength; if (bytes > MAX_RESPONSE_BYTES) throw new Error();
          chunks.push(result.value);
        }
      } finally { await reader.cancel(); reader.releaseLock(); }
      const body = new Uint8Array(bytes); let offset = 0;
      for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
    } catch (error) { if (error instanceof CmsSourceError) throw error; throw new CmsSourceError('SOURCE_UNAVAILABLE', 503); }
  }
  async probe(): Promise<{ available: true; source: 'wordpress'; writesEnabled: false }> {
    const data = await this.request('weact/v1/contents?limit=1');
    if (!data || typeof data !== 'object' || !Array.isArray((data as { items?: unknown }).items)) throw new CmsSourceError('SOURCE_UNAVAILABLE', 503);
    return { available: true, source: 'wordpress', writesEnabled: false };
  }
  async authenticate(header: string | null): Promise<ValidatedSourceSession> {
    const cookie = selectSourceCookie(header);
    if (!cookie) throw new CmsSourceError('AUTH_REQUIRED', 401);
    const response = await this.request('', undefined, cookie);
    try {
      const data = record(response);
      const actor = actorValue(data.actor);
      if (typeof data.restNonce !== 'string' || !/^[A-Za-z0-9]{10}$/.test(data.restNonce) || !Number.isSafeInteger(data.expiresAt)
        || (data.expiresAt as number) <= Date.now() || (data.expiresAt as number) > Date.now() + 365 * 86400000) throw new Error();
      return Object.freeze({ actorId: actor.id, cookie, restNonce: data.restNonce, expiresAt: data.expiresAt as number });
    } catch { throw new CmsSourceError('SOURCE_UNAVAILABLE', 503); }
  }
  private requireSession(session: ValidatedSourceSession | null): asserts session is ValidatedSourceSession {
    if (!session || !Number.isSafeInteger(session.actorId) || session.actorId < 1 || session.expiresAt <= Date.now()
      || selectSourceCookie(session.cookie) !== session.cookie || !/^[A-Za-z0-9]{10}$/.test(session.restNonce)) throw new CmsSourceError('AUTH_REQUIRED', 401);
  }
  async workspace(session: ValidatedSourceSession | null) {
    this.requireSession(session);
    const data = await this.request('weact/v1/next-cms/workspace', session);
    try {
      const workspace = workspaceValue(data);
      if (workspace.actor.id !== session.actorId) throw new Error();
      return workspace;
    } catch { throw new CmsSourceError('SOURCE_UNAVAILABLE', 503); }
  }
  private requireResource(resource: string): void {
    if (typeof resource !== 'string' || resource.length > 100 || !/^[a-z][a-z._]*$/.test(resource)) throw new CmsSourceError('INVALID_REQUEST',400);
    try { resourceId(resource); } catch { throw new CmsSourceError('FORBIDDEN',403); }
  }
  async items(session: ValidatedSourceSession | null, query: CmsFilters & { resource: string; page: number; perPage: number }) {
    this.requireSession(session);
    this.requireResource(query.resource);
    try {
      if (!Number.isSafeInteger(query.page) || query.page < 1 || query.page > 100000 || !Number.isSafeInteger(query.perPage)
        || query.perPage < 1 || query.perPage > 50 || typeof query.q !== 'string' || Buffer.byteLength(query.q,'utf8') > 400
        || !['all',...STATUSES].includes(query.status) || !SORTS.includes(query.sort)) throw new Error();
    } catch { throw new CmsSourceError('INVALID_REQUEST', 400); }
    const params = new URLSearchParams({ ...query, page: String(query.page), perPage: String(query.perPage) });
    const data = await this.request('weact/v1/next-cms/items?' + params, session);
    try { return pageValue(data, query.resource, query.page, query.perPage); }
    catch { throw new CmsSourceError('SOURCE_UNAVAILABLE', 503); }
  }
  async detail(session: ValidatedSourceSession | null, resource: string, id: string): Promise<EditorDocument> {
    this.requireSession(session);
    this.requireResource(resource);
    try { if (!/^wp:[1-9][0-9]{0,14}$/.test(id) || !Number.isSafeInteger(Number(id.slice(3)))) throw new Error(); }
    catch { throw new CmsSourceError('INVALID_REQUEST', 400); }
    const data = await this.request('weact/v1/next-cms/detail?' + new URLSearchParams({ resource, id: id.slice(3) }), session);
    try {
      const summary = summaryValue(data, resource); if (summary.id !== id) throw new Error();
      const raw = record(data).html; if (typeof raw !== 'string') throw new Error();
      const prepared = prepareForEditor(raw);
      return { ...summary, html: prepared.html, compatibility: { editable: false,
        warnings: [...prepared.compatibility.warnings, '기존 자료를 읽기 전용으로 확인하고 있습니다. 저장 연결을 준비 중입니다.'] } };
    } catch { throw new CmsSourceError('SOURCE_UNAVAILABLE', 503); }
  }
  async save(_input: unknown): Promise<never> {
    // No SQL writes or second authority before auth + revision/cutover gates.
    throw new CmsSourceError('WRITE_DISABLED', 503);
  }
}
