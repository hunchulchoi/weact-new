import 'server-only';
import {loadNativeCmsConfig} from './native-cms-config';

/**
 * Native client-account writes use their own explicit deployment switch. This
 * lets the PostgreSQL route run without a WordPress origin while keeping writes
 * closed by default; legacy fixture write settings never enable these routes.
 */
export function clientManagementWritesEnabled():boolean{
 const native=process.env.WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED;
 if(native!=='1')return false;
 try{return Boolean(loadNativeCmsConfig());}catch{return false;}
}
