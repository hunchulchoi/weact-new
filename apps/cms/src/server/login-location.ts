import 'server-only';
/** Legacy call sites may supply source/public origins; native login is a fixed
 * same-origin Next route and never depends on the WordPress source. */
export function loginLocation(_sourceOrigin?: string, _publicOrigin?: string): string {
  return '/admin/login';
}
