import 'server-only';
import { loadConfig } from './config';

export class CmsSourceError extends Error {
  constructor(public code: 'SOURCE_UNAVAILABLE' | 'AUTH_REQUIRED' | 'WRITE_DISABLED', public status: number) {
    super(code === 'AUTH_REQUIRED' ? '로그인이 필요합니다.' : code === 'WRITE_DISABLED' ? '저장 연결을 준비 중입니다.' : '자료를 불러올 수 없습니다. 다시 시도해 주세요.');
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
  private async request(path: string, session?: ValidatedSourceSession): Promise<unknown> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (session) { headers.Cookie = session.cookie; headers['X-WP-Nonce'] = session.restNonce; }
    try {
      const response = await this.fetcher(this.origin + '/wp-json/' + path, {
        method: 'GET', headers, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(5000),
      });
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
    } catch { throw new CmsSourceError('SOURCE_UNAVAILABLE', 503); }
  }
  async probe(): Promise<{ available: true; source: 'wordpress'; writesEnabled: false }> {
    const data = await this.request('weact/v1/contents?limit=1');
    if (!data || typeof data !== 'object' || !Array.isArray((data as { items?: unknown }).items)) throw new CmsSourceError('SOURCE_UNAVAILABLE', 503);
    return { available: true, source: 'wordpress', writesEnabled: false };
  }
  async workspace(session: ValidatedSourceSession | null): Promise<unknown> {
    if (!session || !Number.isSafeInteger(session.actorId) || session.actorId < 1 || session.expiresAt <= Date.now()
      || !session.cookie || /[\r\n]/.test(session.cookie) || !/^[A-Za-z0-9]{10}$/.test(session.restNonce)) throw new CmsSourceError('AUTH_REQUIRED', 401);
    // The existing source policy remains authoritative on every uncached read.
    return this.request('weact/v1/manage/workspace', session);
  }
  async save(_input: unknown): Promise<never> {
    // No SQL writes or second authority before auth + revision/cutover gates.
    throw new CmsSourceError('WRITE_DISABLED', 503);
  }
}
