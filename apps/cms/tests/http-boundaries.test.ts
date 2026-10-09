// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as liveGet } from '../src/app/api/health/live/route';
import { GET as readyGet } from '../src/app/api/health/ready/route';
import {
  DELETE as cmsDelete,
  GET as cmsGet,
  PATCH as cmsPatch,
  POST as cmsPost,
  PUT as cmsPut,
} from '../src/app/api/cms/[...path]/route';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function jsonBody(data: unknown, init: ResponseInit = {}): Response {
  return Response.json(data, init);
}

describe('HTTP health and private CMS route boundaries', () => {
  it('live returns process liveness without upstream dependency', async () => {
    const response = liveGet();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({ status: 'ok', application: 'weact-cms' });
  });

  it('private cms catch-all denies every method with auth-required no-store Vary Cookie', async () => {
    for (const handler of [cmsGet, cmsPost, cmsPut, cmsPatch, cmsDelete]) {
      const response = await handler(new Request('https://weact-new.devfor.link/api/cms/workspace'));
      expect(response.status).toBe(401);
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
      expect(response.headers.get('Vary')).toBe('Cookie');
      await expect(response.json()).resolves.toEqual({
        error: { code: 'AUTH_REQUIRED', message: '로그인이 필요합니다.' },
      });
    }
  });

  it('ready returns 503 when source config is malformed', async () => {
    vi.stubEnv('WEACT_API_BASE_URL', 'https://other.example');
    vi.stubEnv('NODE_ENV', 'production');
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const response = await readyGet();
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({
      status: 'unavailable',
      message: '기존 자료 연결을 확인해 주세요.',
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('ready returns 200 when approved origin answers with source JSON', async () => {
    vi.stubEnv('WEACT_API_BASE_URL', 'https://weact-new.devfor.link');
    const fetcher = vi.fn(async () => jsonBody({ items: [{ public_id: 'e1421946-9047-4c01-b648-994433365967' }] }));
    vi.stubGlobal('fetch', fetcher);
    const response = await readyGet();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({
      status: 'ready',
      source: 'wordpress',
      writesEnabled: false,
    });
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://weact-new.devfor.link/wp-json/weact/v1/contents?limit=1');
    expect(init.cache).toBe('no-store');
  });

  it('ready returns 503 when upstream answers HTML instead of JSON', async () => {
    vi.stubEnv('WEACT_API_BASE_URL', 'https://weact-new.devfor.link');
    const fetcher = vi.fn(async () => new Response('<html>startup private-token</html>', {
      headers: { 'content-type': 'text/html' },
    }));
    vi.stubGlobal('fetch', fetcher);
    const response = await readyGet();
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = await response.json();
    expect(body).toEqual({
      status: 'unavailable',
      message: '기존 자료 연결을 확인해 주세요.',
    });
    expect(JSON.stringify(body)).not.toContain('private-token');
  });
});
