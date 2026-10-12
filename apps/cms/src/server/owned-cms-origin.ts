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

/**
 * Reconstructs the browser-visible URL when Next's internal request URL uses
 * its container host. The forwarded host/protocol must exactly identify the
 * configured public origin; route handlers still enforce their Origin and
 * Fetch-Metadata policy before reading or changing private data.
 */
export function ownedCmsRequestUrl(request: Request, publicOrigin: string, options:{allowLoopbackHttp?:boolean}={}): URL | null {
  let incoming: URL;
  let expected: string;
  try {
    incoming = new URL(request.url);
    const configured=new URL(publicOrigin);
    if(options.allowLoopbackHttp&&configured.protocol==='http:'&&['localhost','127.0.0.1'].includes(configured.hostname)&&!configured.username&&!configured.password&&configured.pathname==='/'&&!configured.search&&!configured.hash)expected=configured.origin;
    else expected = ownedCmsPublicOrigin(publicOrigin);
  } catch {
    return null;
  }
  if (incoming.origin === expected) return incoming;

  const host = request.headers.get('x-forwarded-host');
  const protocol = request.headers.get('x-forwarded-proto');
  if (!host || !protocol || host !== host.trim() || protocol !== protocol.trim() || host.includes(',') || protocol.includes(',')) return null;
  try {
    const forwarded = new URL(`${protocol.toLowerCase()}://${host}`);
    if (forwarded.origin !== expected || forwarded.username || forwarded.password || forwarded.pathname !== '/') return null;
    return new URL(`${incoming.pathname}${incoming.search}${incoming.hash}`, expected);
  } catch {
    return null;
  }
}
