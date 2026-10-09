import 'server-only';
/** Browser navigation uses the public site, independently of internal source transport. */
export function loginLocation(sourceOrigin: string): string {
  const source = new URL(sourceOrigin);
  const loopback = source.protocol === 'http:' && ['localhost','127.0.0.1'].includes(source.hostname) && source.port === '18080';
  const loginOrigin = loopback ? source.origin : 'https://weact-new.devfor.link';
  const returnOrigin = loopback ? `http://${source.hostname}:18081` : 'https://weact-new.devfor.link';
  return loginOrigin+'/wp-login.php?redirect_to='+encodeURIComponent(returnOrigin+'/admin');
}
