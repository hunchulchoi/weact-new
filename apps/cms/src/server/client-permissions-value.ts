import 'server-only';
import {cmsSourceJson} from './cms-source-json';
import {CLIENT_PERMISSIONS_MAX_BYTES} from '@/contracts/client-permission-values';
export {CLIENT_PERMISSIONS_MAX_BYTES,clientPermissionsValue,clientPermissionId,clientPermissionLabel} from '@/contracts/client-permission-values';
function invalid():never{throw new Error('Invalid client permissions');}
/** Preserve integer token proof before JSON.parse collapses native1.0/1e0. */
export function clientPermissionsJson(bytes:Uint8Array):unknown{
 if(bytes.byteLength>CLIENT_PERMISSIONS_MAX_BYTES)invalid();const value=cmsSourceJson(bytes);
 const source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
 for(let i=0;i<source.length;i++){
  if(source[i]==='"'){for(i++;i<source.length;i++){if(source[i]==='\\'){i++;continue;}if(source[i]==='"')break;}continue;}
  if(!/[0-9-]/.test(source[i]!))continue;const start=i;while(/[0-9eE+.\-]/.test(source[i+1]??'!'))i++;
  const raw=source.slice(start,i+1);if(!/^(?:0|[1-9][0-9]*)$/.test(raw)||!Number.isSafeInteger(Number(raw)))invalid();
 }
 return value;
}
