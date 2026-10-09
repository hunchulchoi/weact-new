import { describe, expect, it } from 'vitest';
import { normalizeCmsMediaUrl } from '@/lib/media-url';
const path = `/wp-json/weact/v1/cms-media/7/12/11111111-1111-4111-8111-111111111111/v1/${'a'.repeat(64)}/detail_1600.webp`;
describe('CMS derivative image URL boundary', () => {
  it('normalizes only exact authorized source derivative paths', () => {
    expect(normalizeCmsMediaUrl(path)).toBe('https://weact-new.devfor.link' + path);
    expect(normalizeCmsMediaUrl('https://weact-new.devfor.link' + path)).toBe('https://weact-new.devfor.link' + path);
    const route = path.replace('/wp-json', '');
    expect(normalizeCmsMediaUrl('/?rest_route=' + encodeURIComponent(route))).toBe('https://weact-new.devfor.link' + path);
  });
  it('rejects tokens, fragments, arbitrary originals/admin paths, other hosts and malformed identifiers', () => {
    for (const raw of [path + '?_wpnonce=private', path + '?X-Amz-Credential=private', path + '#fragment',
      '/wp-admin/admin-post.php?action=anything', '/wp-content/uploads/original.webp', '//weact-new.devfor.link' + path,
      'https://tracker.example' + path, path.replace('/12/', '/0/'), path.replace('/v1/', '/v0/'),
      path.replace('detail_1600.webp', 'original.jpg'), '/?rest_route=' + encodeURIComponent(path.replace('/wp-json', '')) + '&rest_route=x']) {
      expect(normalizeCmsMediaUrl(raw)).toBeNull();
    }
  });
});
