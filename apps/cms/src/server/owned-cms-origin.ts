/** Validates the public origin used by native session handlers. HTTP is restricted to local dev. */
export function ownedCmsPublicOrigin(value: string): string {
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('Invalid CMS public origin'); }
  const validShape = !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash;
  const secure = url.protocol === 'https:';
  const localDevelopment = process.env.WEACT_CMS_LOCAL_HTTP_ORIGIN === '1'
    && url.protocol === 'http:' && url.hostname === 'localhost' && url.port !== '';
  if (!validShape || (!secure && !localDevelopment)) throw new Error('Invalid CMS public origin');
  return url.origin;
}
