// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ resolve: vi.fn(), save: vi.fn() }));
vi.mock('../src/server/owned-cms-session-runtime', () => ({ ownedCmsSessionRuntime: { resolve: mock.resolve } }));
vi.mock('../src/server/cms-postgres-runtime', () => ({ cmsPostgresRuntime: () => ({ legacyCmsWrites: { save: mock.save } }) }));

import { POST } from '../src/app/api/cms/[...path]/route';

const origin = 'https://weact-new.devfor.link';
const token = 'e'.repeat(64);
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('saves imported articles through the Next PostgreSQL writer without contacting WordPress', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  mock.resolve.mockResolvedValue({ actorId: 'weact:staff-17', sessionId: 'eeaef62a-3931-43c0-ae41-7c7caa6a2db3', expiresAt: Date.now() + 60_000, identityVersion: 'sha256:' + 'a'.repeat(64) });
  const input={resource:'stories.rescue',id:'wp:17',version:'sha256:'+'b'.repeat(64),title:'구조 소식',html:'<p>본문</p>',category:'rescue',intent:'save'};
  mock.save.mockResolvedValue({status:'draft',id:input.id});

  const response = await POST(new Request(origin + '/api/cms/save', {
    method: 'POST',
    headers: { Cookie: `__Host-weact-cms=${token}`, Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }));

  expect(response.status).toBe(200);
  await expect(response.json()).resolves.toEqual({status:'draft',id:input.id});
  expect(mock.resolve).toHaveBeenCalledExactlyOnceWith(token);
  expect(mock.save).toHaveBeenCalledExactlyOnceWith('weact:staff-17',input);
  expect(fetcher).not.toHaveBeenCalled();
});
