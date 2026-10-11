// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { POST as contentPreviewPost } from '../src/app/api/cms/content/[id]/preview/route';
import { GET as contentPreviewPhotoGet } from '../src/app/api/cms/content/[id]/preview-photo/route';
import { POST as linkMetadataPost } from '../src/app/api/cms/link-metadata/route';
import { POST as linkThumbnailPost } from '../src/app/api/cms/link-thumbnail/route';

afterEach(() => vi.unstubAllGlobals());

it('keeps admin content APIs on Next handlers and retires only the former editor bridges', () => {
  const native = [
    ['animals/route.ts', 'animal-management-http'],
    ['animals/[id]/route.ts', 'animal-management-http'],
    ['animals/[id]/history/route.ts', 'animalManagementHistoryRequest'],
    ['animals/[id]/name/route.ts', 'animal-management-http'],
    ['animals/[id]/photos/route.ts', 'animalManagementPhotosRequest'],
    ['animals/[id]/state/route.ts', 'animal-management-http'],
    ['client-accounts/route.ts', 'client-management-native-http'],
    ['client-permissions/route.ts', 'client-management-native-http'],
  ];
  for (const [route, handler] of native) {
    const source = readFileSync(resolve(process.cwd(), 'src/app/api/cms', route), 'utf8');
    expect(source, route).toContain(handler);
    expect(source, route).not.toMatch(/WordPressSource|wp-admin|wp-json/i);
  }

  for (const route of ['content/[id]/preview/route.ts', 'content/[id]/preview-photo/route.ts', 'link-metadata/route.ts', 'link-thumbnail/route.ts']) {
    const source = readFileSync(resolve(process.cwd(), 'src/app/api/cms', route), 'utf8');
    expect(source, route).toContain('legacy-editor-retirement-http');
    expect(source, route).not.toMatch(/WordPressSource|wp-admin|wp-json/i);
  }
});

it('retires former preview and link editor bridges without invoking upstream transport', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const origin = 'https://weact-new.devfor.link';
  const requests: Array<[string, 'GET' | 'POST', (request: Request) => Response | Promise<Response>]> = [
    ['/api/cms/content/legacy%3A00000000-0000-4000-8000-000000000001/preview', 'POST', contentPreviewPost],
    ['/api/cms/content/legacy%3A00000000-0000-4000-8000-000000000001/preview-photo', 'GET', contentPreviewPhotoGet],
    ['/api/cms/link-metadata', 'POST', linkMetadataPost],
    ['/api/cms/link-thumbnail', 'POST', linkThumbnailPost],
  ];
  for (const [path, method, handler] of requests) {
    const response = await handler(new Request(origin + path, { method }));
    expect(response.status, path).toBe(410);
    expect(response.headers.get('cache-control'), path).toBe('private, no-store');
    await expect(response.json(), path).resolves.toEqual({ error: { code: 'LEGACY_ENDPOINT_RETIRED' } });
  }
  expect(fetcher).not.toHaveBeenCalled();
});

it('returns a bodyless 410 for retired HEAD requests', async () => {
  const response = await contentPreviewPost(new Request('https://weact-new.devfor.link/api/cms/content/legacy%3A00000000-0000-4000-8000-000000000001/preview', { method: 'HEAD' }));
  expect(response.status).toBe(410);
  expect(await response.text()).toBe('');
});
