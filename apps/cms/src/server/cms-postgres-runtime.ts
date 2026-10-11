import 'server-only';
import {createCmsPostgresRuntime} from '../infrastructure/postgres-runtime';

const KEY=Symbol.for('weact.cms.next.postgres.runtime');
/** One lazy pg pool per Node process, shared by every owned-CMS HTTP adapter. */
export function cmsPostgresRuntime(){
 const root=globalThis as typeof globalThis&{[KEY]?:ReturnType<typeof createCmsPostgresRuntime>};
 return root[KEY]??(root[KEY]=createCmsPostgresRuntime());
}
