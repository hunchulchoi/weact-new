import 'server-only';

export class NativeCmsConfigError extends Error {
  constructor() { super('CMS 공개 주소 설정을 확인해 주세요.'); this.name = 'NativeCmsConfigError'; }
}

type Environment = Record<string, string | undefined>;

/** Config needed by Next-owned routes, with no dependency on the retired WP origin. */
export function loadNativeCmsConfig(env: Environment = process.env): { publicOrigin: string } {
  const raw = env.WEACT_CMS_PUBLIC_ORIGIN;
  if (!raw || raw.length > 300 || /[\\\u0000-\u0020\u007f]/.test(raw)) throw new NativeCmsConfigError();
  let url: URL;
  try { url = new URL(raw); } catch { throw new NativeCmsConfigError(); }
  if (url.origin !== raw || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new NativeCmsConfigError();
  }
  if (raw === 'https://weact-new.devfor.link') return { publicOrigin: raw };
  if (raw === 'https://weact-next.devfor.link') return { publicOrigin: raw };
  const loopback = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  const localDev = loopback && ['development', 'test'].includes(env.NODE_ENV ?? '') && ['18081', '18082'].includes(url.port);
  const localCompose = loopback && url.port === '18080' && env.WEACT_CMS_LOCAL_HTTP_ORIGIN === '1';
  const invalidLocalFlag = env.WEACT_CMS_LOCAL_HTTP_ORIGIN !== undefined && env.WEACT_CMS_LOCAL_HTTP_ORIGIN !== '1';
  const local = !invalidLocalFlag && (localDev || localCompose);
  if (!local) throw new NativeCmsConfigError();
  return { publicOrigin: raw };
}
