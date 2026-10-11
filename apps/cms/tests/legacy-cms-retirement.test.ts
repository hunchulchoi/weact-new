// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';

const mock = vi.hoisted(() => ({ resolve: vi.fn() }));
vi.mock('../src/server/owned-cms-session-runtime', () => ({ ownedCmsSessionRuntime: { resolve: mock.resolve } }));

import { POST } from '../src/app/api/cms/[...path]/route';

const origin = 'https://weact-new.devfor.link';
const token = 'e'.repeat(64);
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('retires generic content writes after Next session validation without contacting WordPress', async () => {
  const fetcher = vi.fn();
  vi.stubGlobal('fetch', fetcher);
  mock.resolve.mockResolvedValue({ actorId: 'weact:staff-17', sessionId: 'eeaef62a-3931-43c0-ae41-7c7caa6a2db3', expiresAt: Date.now() + 60_000, identityVersion: 'sha256:' + 'a'.repeat(64) });

  const response = await POST(new Request(origin + '/api/cms/save', {
    method: 'POST',
    headers: { Cookie: `__Host-weact-cms=${token}`, Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Draft' }),
  }));

  expect(response.status).toBe(410);
  await expect(response.json()).resolves.toEqual({ error: { code: 'LEGACY_EDITOR_RETIRED' } });
  expect(mock.resolve).toHaveBeenCalledExactlyOnceWith(token);
  expect(fetcher).not.toHaveBeenCalled();
});
