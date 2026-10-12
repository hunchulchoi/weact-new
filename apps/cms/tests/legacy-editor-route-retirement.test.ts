// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GET as animalsGet } from '../src/app/api/cms/animals/route';
import { POST as animalNamePost } from '../src/app/api/cms/animals/[id]/name/route';
import { GET as clientPermissionsGet } from '../src/app/api/cms/client-permissions/route';
import { POST as contentPreviewPost } from '../src/app/api/cms/content/[id]/preview/route';
import { GET as contentPreviewPhotoGet } from '../src/app/api/cms/content/[id]/preview-photo/route';
import { POST as linkMetadataPost } from '../src/app/api/cms/link-metadata/route';
import { POST as linkThumbnailPost } from '../src/app/api/cms/link-thumbnail/route';

afterEach(() => vi.unstubAllGlobals());

it('keeps every legacy admin API route off the former WordPress adapters', () => {
  const routes = [
    'animals/route.ts', 'animals/[id]/route.ts', 'animals/[id]/history/route.ts', 'animals/[id]/name/route.ts',
    'animals/[id]/photos/route.ts', 'animals/[id]/photos/[asset]/route.ts', 'animals/[id]/state/route.ts', 'animals/thumbnails/route.ts',
    'content/[id]/preview/route.ts', 'content/[id]/preview-photo/route.ts', 'link-metadata/route.ts', 'link-thumbnail/route.ts',
  ];
  for (const route of routes) {
    const source = readFileSync(resolve(process.cwd(), 'src/app/api/cms', route), 'utf8');
    expect(source, route).toContain('legacy-editor-retirement-http');
    expect(source, route).not.toMatch(/WordPressSource|animal-source|content-preview-source|link-metadata-http|client-management-route/);
  }
  for(const route of ['client-accounts/route.ts','client-permissions/route.ts']){
    const source=readFileSync(resolve(process.cwd(),'src/app/api/cms',route),'utf8');
    expect(source,route).toContain('client-management-native-http');
    expect(source,route).not.toMatch(/legacy-editor-retirement-http|client-management-http|wp-admin|wp-json/i);
  }
  for(const route of ['client-accounts/change/route.ts','client-permissions/change/route.ts']){
    const source=readFileSync(resolve(process.cwd(),'src/app/api/cms',route),'utf8');
    expect(source,route).toContain('client-management-mutation-native-http');
    expect(source,route).not.toMatch(/legacy-editor-retirement-http|wp-admin|wp-json/i);
  }
});

it('retires old WP-backed admin API families without invoking upstream transport', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  const origin = 'https://weact-new.devfor.link';
  const requests: Array<[string, 'GET' | 'POST', (request: Request) => Response | Promise<Response>]> = [
    ['/api/cms/animals', 'GET', animalsGet],
    ['/api/cms/animals/00000000-0000-4000-8000-000000000001/name', 'POST', animalNamePost],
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
  const response = await animalsGet(new Request('https://weact-new.devfor.link/api/cms/animals', { method: 'HEAD' }));
  expect(response.status).toBe(410);
  expect(await response.text()).toBe('');
});
