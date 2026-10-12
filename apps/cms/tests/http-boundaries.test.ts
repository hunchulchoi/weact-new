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
const h=vi.hoisted(()=>({probe:vi.fn()}));
vi.mock('../src/server/owned-cms-readiness-runtime',()=>({ownedCmsReadinessRuntime:{probe:h.probe}}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('HTTP health and private CMS route boundaries', () => {
  it('live returns process liveness without upstream dependency', async () => {
    const response = liveGet();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({ status: 'ok', application: 'weact-cms' });
  });

  it('private cms catch-all denies every method with auth-required no-store Vary Cookie', async () => {
    for (const handler of [cmsGet]) {
      const response = await handler(new Request('https://weact-new.devfor.link/api/cms/workspace'));
      expect(response.status).toBe(401);
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
      expect(response.headers.get('Vary')).toBe('Cookie');
      await expect(response.json()).resolves.toMatchObject({
        error: { code: 'AUTH_REQUIRED' },
      });
    }
    for (const handler of [cmsPost, cmsPut, cmsPatch, cmsDelete]) {
      const response = await handler(new Request('https://weact-new.devfor.link/api/cms/workspace', { method: handler === cmsPost ? 'POST' : handler === cmsPut ? 'PUT' : handler === cmsPatch ? 'PATCH' : 'DELETE' }));
      expect(response.status).toBe(410);
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
      expect(response.headers.get('Vary')).toBe('Cookie');
      await expect(response.json()).resolves.toMatchObject({ error: { code: 'LEGACY_EDITOR_RETIRED' } });
    }
  });

  it('ready returns 503 when the PostgreSQL schema is not ready', async () => {
    h.probe.mockResolvedValue(false);
    const response = await readyGet();
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({
      status: 'unavailable',
      application: 'weact-cms',
    });
    expect(h.probe).toHaveBeenCalledOnce();
  });

  it('ready returns 200 when the Next-owned PostgreSQL schema is ready', async () => {
    h.probe.mockResolvedValue(true);
    const response = await readyGet();
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    await expect(response.json()).resolves.toEqual({
      status: 'ready',
      application: 'weact-cms',
      storage: 'postgres',
    });
    expect(h.probe).toHaveBeenCalledOnce();
  });

  it('ready returns 503 when the database probe fails without exposing its error', async () => {
    h.probe.mockRejectedValue(new Error('private database password'));
    const response = await readyGet();
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    const body = await response.json();
    expect(body).toEqual({
      status: 'unavailable',
      application: 'weact-cms',
    });
    expect(JSON.stringify(body)).not.toContain('private database password');
  });
});
