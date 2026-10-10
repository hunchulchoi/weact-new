import 'server-only';
import {ClientManagementHttp} from './client-management-http';
import {clientAccountsValue} from './client-accounts-value';
import type {ClientAccountPage} from '@/contracts/client-accounts';
type Fetcher=(url:string,init:RequestInit)=>Promise<Response>;
/** Native accounts-mode verifies independent delegation on every read. */
export class ClientAccountsSource{
 private readonly http:ClientManagementHttp;
 constructor(origin:string,fetcher:Fetcher=fetch){this.http=new ClientManagementHttp(origin,fetcher);}
 load(header:string|null,external?:AbortSignal):Promise<ClientAccountPage>{return this.http.read('accounts',header,clientAccountsValue,external);}
}
