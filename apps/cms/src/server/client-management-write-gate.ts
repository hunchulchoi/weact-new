import 'server-only';
import {loadConfig} from './config';
import {loadNativeCmsConfig} from './native-cms-config';

/**
 * Native client-account writes use their own explicit deployment switch. This
 * lets the PostgreSQL route run without a WordPress origin while keeping writes
 * closed by default. The legacy fixture contract remains for old callers only.
 */
export function clientManagementWritesEnabled():boolean{
 const native=process.env.WEACT_CMS_NATIVE_CLIENT_WRITES_ENABLED;
 if(native!==undefined){
  if(native!=='0'&&native!=='1')return false;
  try{loadNativeCmsConfig();return native==='1';}catch{return false;}
 }
 try{return loadConfig().writesEnabled;}catch{return false;}
}
