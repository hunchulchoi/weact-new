import 'server-only';
/** Browser navigation uses the public site, independently of internal source transport. */
export function loginLocation(sourceOrigin: string, publicOrigin?: string): string {
  const source = new URL(sourceOrigin);
  const loopback = source.protocol === 'http:' && ['localhost','127.0.0.1'].includes(source.hostname) && source.port === '18080';
  const returnOrigin = publicOrigin ?? (loopback ? `http://${source.hostname}:18081` : 'https://weact-new.devfor.link');
  const localReturn = /^http:\/\/(?:localhost|127\.0\.0\.1):1808[12]$/.test(returnOrigin);
  if (returnOrigin !== 'https://weact-new.devfor.link' && !(localReturn && (loopback || source.origin === 'http://weact-new-nginx-1'))) throw new Error('Invalid CMS return origin');
  const loginOrigin = localReturn ? `http://${new URL(returnOrigin).hostname}:18080` : loopback ? source.origin : 'https://weact-new.devfor.link';
  return loginOrigin+'/wp-login.php?redirect_to='+encodeURIComponent(returnOrigin+'/admin');
}
