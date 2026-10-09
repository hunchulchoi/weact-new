// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { WordPressSource, CmsSourceError } from '../src/server/wordpress-source';

const origin = 'https://weact-new.devfor.link';
describe('temporary WordPress source adapter', () => {
  it('checks the existing public service with bounded no-cache server requests', async () => {
    const fetcher = vi.fn(async () => Response.json({ items: [{ public_id: 'e1421946-9047-4c01-b648-994433365967', title: '공개 자료', kind: 'story' }] }));
    const source = new WordPressSource(origin, fetcher);
    expect(await source.probe()).toEqual({ available: true, source: 'wordpress', writesEnabled: false });
    const [url, options] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(origin + '/wp-json/weact/v1/contents?limit=1');
    expect(options.cache).toBe('no-store'); expect(options.redirect).toBe('error');
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.stringify(options.headers)).not.toMatch(/cookie|nonce|authorization/i);
  });
  it('rejects startup HTML, unknown JSON and source failure without returning body or credentials', async () => {
    for (const response of [new Response('<html>startup private-token</html>'), Response.json({ secret: 'private-token' }),
      new Response('private-token', { status: 403 }), Response.json({ items: 'not an array' })]) {
      const source = new WordPressSource(origin, async () => response);
      await expect(source.probe()).rejects.toThrow(CmsSourceError);
      try { await new WordPressSource(origin, async () => response.clone()).probe(); }
      catch (error) { expect(String(error)).not.toContain('private-token'); }
    }
  });
  it('does not request private data without a server-validated session', async () => {
    const fetcher = vi.fn(); const source = new WordPressSource(origin, fetcher);
    await expect(source.workspace(null)).rejects.toMatchObject({ code: 'AUTH_REQUIRED', status: 401 });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('never writes during the foundation phase even with a forged requested source', async () => {
    const fetcher = vi.fn(); const source = new WordPressSource(origin, fetcher);
    await expect(source.save({ source: 'custom', title: '입력 보존' })).rejects.toMatchObject({ code: 'WRITE_DISABLED', status: 503 });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
