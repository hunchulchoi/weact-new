/** Public, credential-free CmsMedia derivatives only. Private preview uses a future authorized BFF. */
const SOURCE_ORIGIN = 'https://weact-new.devfor.link';
const DERIVATIVE = /^\/weact\/v1\/cms-media\/(?:0|[1-9][0-9]*)\/[1-9][0-9]*\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/v[1-9][0-9]*\/[0-9a-f]{64}\/(?:card_320|card_640|detail_960|detail_1600)\.webp$/;
export function normalizeCmsMediaUrl(raw: string): string | null {
  if (typeof raw !== 'string' || !raw || raw.length > 1600 || /[\\\u0000-\u0020\u007f]/.test(raw) || raw.startsWith('//')) return null;
  try {
    const url = new URL(raw, SOURCE_ORIGIN);
    if (url.origin !== SOURCE_ORIGIN || url.username || url.password || url.hash) return null;
    if (url.pathname.startsWith('/wp-json/') && !url.search && DERIVATIVE.test(url.pathname.slice('/wp-json'.length))) return url.href;
    const keys = [...url.searchParams.keys()];
    if (url.pathname !== '/' || keys.length !== 1 || keys[0] !== 'rest_route') return null;
    const route = url.searchParams.get('rest_route')!;
    return DERIVATIVE.test(route) ? SOURCE_ORIGIN + '/wp-json' + route : null;
  } catch { return null; }
}
