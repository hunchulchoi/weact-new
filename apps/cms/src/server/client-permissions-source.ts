import 'server-only';
import {ClientManagementHttp} from './client-management-http';
import {clientPermissionsValue} from './client-permissions-value';
import type {ClientPermissionsPage} from '@/contracts/client-permissions';
type Fetcher=(url:string,init:RequestInit)=>Promise<Response>;
/** No actor roles or capabilities are inferred locally. Native mode is authority. */
export class ClientPermissionsSource{
 private readonly http:ClientManagementHttp;
 constructor(origin:string,fetcher:Fetcher=fetch){this.http=new ClientManagementHttp(origin,fetcher);}
 load(header:string|null,external?:AbortSignal):Promise<ClientPermissionsPage>{return this.http.read('permissions',header,clientPermissionsValue,external);}
}
